import { footprintBBox } from "./render/buildings";
import { findDiveWater, findOutdoorVenue, OUTDOOR_SEARCH_RADIUS, type OutdoorPoint } from "./render/outdoorVenue";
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

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, MutableRefObject, ReactNode } from "react";
import * as THREE from "three";
import { api, type ApiResponse } from "../api";
import { findStationRoute, getLocations, metroLinesForCity, realKmOf, resolveLoc, stationLocId } from "../data";
import { MetroMapModal } from "../MetroMap";
import { MusicMenu } from "../MusicMenu";
import { LivehouseModal } from "../Livehouse";
import { PlacesMapModal } from "../PlacesMap";
import { speakChineseLine, stopSpeech } from "./gameplay/speech";
import { loadMeta, saveMeta, bump, rollWeek, touchStreak, streakReward, dateKey, checkAchievements, ACHIEVEMENTS, WEEKLY_GOALS } from "../meta";
import { deviceId } from "../analytics";
import { defaultLifestyleState, sanitizeLifestyleState, JOB_LADDER, COURSES, COUNSELOR_ROUTES, INTERVIEW_QUESTIONS } from "../round2/lifestyles";
import type { LifestyleState } from "../round2/lifestyles";
import { AccountModal, accountToken } from "../Account";
import { localLegacyBalance, localPlayerIdentity } from "../playerIdentity";
import { buildingAreaM2, buildingDisplayName, createEmptySliceCity, enuToLatLon, latLonToEnu, loadWorldCity, loadShenzhenCityDetail, loadRegionWorldIndex, loadRegionWorldCell, loadFullCityTileIndex, loadFullCityTile, loadShenzhenNavMeshBytes, toSharedWorldCity, WORLD_CITY_NAMES, type WorldCityId, type WorldRegionId, type FullCityTileIndex } from "./cityData";
import type { SliceBuilding, SliceCity, SliceRoad, SliceStreetLine } from "./cityData";
import { GBA_ICONIC_PACK70_SITES } from "./data/gbaIconicPack";
import { getCommercialShopCatalog } from "./data/gbaMallCatalog";
import type { CommercialLayout } from "./gameplay/commercialInteriors";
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
import { createTidewaterMeadow } from "./render/tidewaterMeadow";
import {
  chunkKeyOf,
  chunkRectOf,
  createChunkStreamer,
  roadKeysForCity,
  cityRoadsForChunk,
} from "./render/streaming";
import type { ChunkStreamer } from "./render/streaming";
import { FullCityTileStreamer } from "./fullCityTiles";
import { cityMapLabels, clearGroundRoadGuardRails, createCitySceneSnapshot, nearbyStreetName, type CityMapLabel } from "./citySceneSnapshot";
import { createPerfHud } from "./render/hud";
import type { PerfHud } from "./render/hud";
import { createWorld2Scene } from "./render/scene";
import type { GraphicsQualityPreset, World2Scene } from "./render/scene";
import { ringContains, ringDistance } from "./render/shoreGeometry";
import { createUndergroundLayer } from "./render/underground";
import {
  PLAYER_HERO_VARIANT,
  loadCharacterRig,
  createCharacterController,
  type CharacterVariant,
} from "./gameplay/character";
import type { CharacterActor, CharacterController, Vec3Like } from "./gameplay/character";
import { createVehicleController } from "./gameplay/vehicle";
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
import { careerRankFor, createGbaUrbanLife, GBA_CLIMATE_EVENTS, GBA_LIFE_PATHS, GBA_PROPERTY_TIERS, GBA_RANDOM_ENCOUNTERS, GBA_TRADE_GOODS, GBA_WEAPONS, type BayLifePath, type GbaClimateEvent, type GbaUrbanLife, type GbaWeaponId } from "./gameplay/gbaUrbanLife";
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
import { createStreetAmenities, type BenchSeat, type BusStop } from "./render/streetAmenities";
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
import { World3DLabelsOverlay } from "./render/worldLabels";
import { BayOverview } from "./render/BayOverview";
import { REGION_NAMES as GBA_REGION_NAMES, loadAtlasRegions, loadCityNames, loadMapTile, mapCellKeys, rankAtlasSearch, type MapPoint } from "./data/explorationAtlas";
import { ROUTE_ACCESS_METERS, routeProgress, type CongestionZone, type RouteMode, type RouteStrategy } from "./gameplay/explorationRoute";
import { formatGameClock, planGbaPublicTransit, type TransitOption } from "./data/gbaTransitPlanner";
import { atlasKmToWorld, livePose, setLivePose, worldToAtlas } from "./gameplay/miniFrame";
import { createPlaceSigns } from "./render/placeSigns";
import { createGbaLandmarks, GBA_LANDMARK_SITES, type GbaLandmarksLayer } from "./render/gbaLandmarks";
import { classifyBuildingForKit, createGbaBuildingKitController, isBespokeLandmarkOccupied, isHuaqiaoStreetBuilding, isInsideWowReplicaPark, type GbaBuildingKitController } from "./render/gbaBuildingKit";
import { composeParkPhoto, nearestWowPhotoPlace, PARK_CLIP_LIMIT, PARK_CLIP_MAX_MS, parkClipFilename, parkExportDirectory, parkPhotoFilename, releaseParkClip, saveParkFile, type ParkClip, type ParkPhoto } from "./gameplay/parkAlbum";
import { startCanvasRecorder, type CanvasRecorder } from "./gameplay/parkVideo";
import { createGbaProBlocksLayer, loadProBlocksManifest, type ProBlocksManifest } from "./render/gbaProBlocks";
import { fetchGbaLiveWeather, getBeijingHourNow, type GbaLiveWeather } from "./data/gbaLiveWeather";
import {
  deleteCustomGlbRecord,
  loadAllCustomGlbRecords,
  saveCustomGlbRecord,
  type SavedCustomGlbMeta,
} from "./data/customGlbStore";
import {
  clearCityPackCache,
  downloadAllCityPacks,
  downloadCityPack,
  formatPackSize,
  GBA_CITY_ORDER,
  getCityBuildingPacks,
  inspectCachedCityPacks,
} from "./render/buildingPackManager";
import { createLivingDiorama, DEFAULT_DIORAMA_CONFIG, type DioramaConfig, type LivingDioramaSystem } from "./render/livingDiorama";
import { Panorama360View } from "./render/Panorama360Modal";
import { createMetroEntrances } from "./render/metroEntrances";
import { isCoastalWater, loadBayCoast, nearestCoastalLand } from "./render/mappedCoast";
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
import type { ChatAction } from "../npc";
import { MUSIC_PICKS, isBackgroundMuted, musicPick, playCombatSfx, playPlayerFootstep, setBackgroundMuted, setMusicPick, setSound, setWorld as setSoundWorld, sfx, soundOn, soundWanted, wakeSound } from "../sound";
import { KEY_ACTION_LIST, formatKeyLabel, getKeyBindings, matchesKeyAction, resetKeyBindings, setKeyBinding, type KeyActionId, type KeyBindingsMap } from "./gameplay/keybindings";
import { createCityLawSystem, type CityLawSnapshot, type CityLawSystem } from "./gameplay/cityLaw";
import { createVehicleDamageSystem } from "./gameplay/vehicleDamage";
import { createWorldEventBus } from "./gameplay/worldEventBus";
import { createSocialEthicsEngine } from "./gameplay/socialEthics";
import { createCareerStoryLoop, type CareerChapterState } from "./gameplay/careerStoryLoop";
import { planLocalRoadChain } from "./gameplay/openPilotL4";
import { installMeshBvh } from "./gameplay/bvhAccelerator";
import { SocialMemoryStream } from "./gameplay/yukaCityBrain";
import { createStreetMicroEcology } from "./render/streetMicroEcology";
import { createConstructionZonesSystem, type ConstructionSiteInfo, type ConstructionZonesSystem } from "./render/constructionZones";
import { ConstructionModal } from "./ui/ConstructionModal";
import {
  createScenicAttractionsSystem,
  type ScenicAttractionsSystem,
  type ScenicSnapshot,
} from "./render/scenicAttractions";
import {
  createScenicPhysicalWorldSystem,
  getScenicSpotEnu,
  type PhysicalCheckpointState,
  type ScenicPhysicalWorldSystem,
} from "./render/scenicPhysicalWorld";
import {
  createAviationAndSportsSystem,
  AVIATION_SPORT_CATALOG,
  CONCERT_SONG_LIST,
  GUITAR_NOTES,
  type AviationAndSportsSystem,
  type AviationSportSnapshot,
} from "./render/aviationAndSports";
import { AviationSportsModal } from "./ui/AviationSportsModal";
import {
  SCENIC_UNIQUE_EXPERIENCES,
  loadCompletedScenicStamps,
  markScenicStampCompleted,
} from "./data/scenicUniquePlay";
import {
  mountActorToSocket,
  unmountActorFromSocket,
  updateHelicopterPilot,
  updateSportRiderPose,
  type MountedActorState,
} from "./gameplay/motionBinding";
import {
  ALL_GBA_SCENIC_SPOTS,
  ANNUAL_PASS_PRICE,
  hasGbaAnnualPass,
  setGbaAnnualPassOwned,
  type ScenicTicketSpec,
} from "./data/gba11ScenicCatalog";
import { ScenicPlayModal } from "./ui/ScenicPlayModal";
import {
  applyCharacterCustomization,
  customizationToHeroLook,
  customizationWithCareerOverlay,
  GBA_COSTUME_PRESETS,
  loadCharacterCustomization,
  loadPlayerProfile,
  saveCharacterCustomization,
  savePlayerProfile,
  type CharacterCustomization,
  type PlayerProfile,
} from "./gameplay/characterStudio";
import { CharacterStudioModal } from "./ui/CharacterStudioModal";
import { InteriorDirectoryModal, type InteriorShowcaseItem } from "./ui/InteriorDirectoryModal";
import { HomeDesignerModal } from "./ui/HomeDesignerModal";
import { HOME_FLOORPLANS, HOME_STYLE_PRESETS, loadHomeBlueprint, loadLastSpawnMode, saveHomeBlueprint, saveLastSpawnMode, type HomeBlueprint } from "./data/homeDesignerBlueprint";
import { DrivingHudBar } from "./ui/DrivingHudBar";
import { CareerTrackerPill } from "./ui/CareerTrackerPill";
import { createRemoteCrowdManager, type RemoteCrowdManager, type RemoteCrowdStats } from "./gameplay/remoteCrowd";

// ---------------------------------------------------------------------------
// Real slice anchors — derived from slice-city.json, not invented.
// ---------------------------------------------------------------------------

// The neighborhood GLBs supply the visuals. Their synced footprints supply collision.
// Exclude overhead canopies/bridges/roofs/underground footprints so open plazas & streets never get invisible walls!
function hasStreetBuildingCollision(building: SliceBuilding): boolean {
  if (/^(roof|canopy|bridge|skybridge|carport|underground)$/i.test(building.kind ?? "")) return false;
  return building.id.startsWith("hqxc-v4-") || !isBespokeLandmarkOccupied(building);
}

const DYNAMIC_BUILDING_COLLISION_RADIUS_M = 135;
// Rebuild the sliding window every 65 m (with per-frame budgeting for 48-135 m buildings)
// so dense urban-village tiles (4,500+ buildings) NEVER stall driving with 50-100 ms collider spikes.
const DYNAMIC_BUILDING_COLLISION_REFRESH_M = 65;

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
    if (building.enterable || building.id === "b1415166820" || building.footprint.length < 4 || building.height < 2.8) return [];
    const pt0 = building.footprint[0]!;
    if (Math.abs(pt0[0] - focus.x) > 680 || Math.abs(pt0[1] - focus.z) > 680) return [];
    const entrance = doorTriggerFor(building);
    const dist = Math.hypot(entrance.door.x - focus.x, entrance.door.z - focus.z);
    if (dist > 620) return [];

    const rawName = building.venue?.name ?? building.name ?? "";
    const market = /超市|便利店|超級市場|百货|市场|7-Eleven|全家|美宜佳|supermarket|mercearia/i.test(rawName);
    const cafe = /咖啡|奶茶|茶饮|糖水|甜品|烘培|面包|coffee|caf[eé]/i.test(rawName);
    const teahouse = /茶室|茶馆|茶艺|非遗|祠|古玩|雅集|teahouse/i.test(rawName);
    const restaurant = /餐厅|餐廳|酒楼|酒家|茶餐厅|茶楼|火锅|烧腊|食府|饭店|美食|大排档|restaurant|dining/i.test(rawName);
    const hotel = /酒店|宾馆|賓館|度假村|客栈|旅馆|hotel|resort/i.test(rawName);
    const cinema = /影院|电影|電影|剧场|劇場|剧院|劇院|戏院|演艺|音乐厅|cinema|theatre|theater/i.test(rawName);
    const ktv = /KTV|Livehouse|酒吧|夜总会|会所|俱乐部|轰趴|bar|club|lounge/i.test(rawName);
    const gym = /健身|体育|运动|拳馆|游泳|球馆|gym|fitness|sport/i.test(rawName);
    const dojo = /武馆|咏春|洪拳|国术|醒狮|太极|功夫|dojo|martial/i.test(rawName);
    const policeStation = /警|派出所|公安局|治安|交警|特警|police/i.test(rawName);
    const courthouse = /法院|法庭|检察院|仲裁|司法|政务|政府|court/i.test(rawName);
    const clinic = /医院|醫院|社区健康服务中心|医疗中心|門診|门诊|诊所|药房|hospital|clinic/i.test(rawName);
    const classroom = /学[校院]|學[校院]|大学|大學|小學|小学|中學|中学|幼儿园|幼稚園|书院|培训|school|university|escola/i.test(rawName);
    const mall = /购物中心|購物中心|商場|商场|万象天地|商业广场|天地|广场|城|shopping mall|^[圓圆]方(?: elements)?$/i.test(rawName);
    const library = /图书馆|圖書館|城市书房|书城|书店|文化馆|博物馆|展览馆|library|museum|biblioteca/i.test(rawName);
    const office = /写字楼|辦公樓|办公楼|办公大楼|大厦|大廈|中心|科技|金融|研发|总部|office tower/i.test(rawName);

    let layout: CommercialLayout | null = building.venue?.layout ?? (
      market ? "market"
      : cafe ? "cafe"
      : teahouse ? "teahouse"
      : restaurant ? "restaurant"
      : hotel ? "hotel"
      : cinema ? "cinema"
      : ktv ? "ktv"
      : gym ? "gym"
      : dojo ? "dojo"
      : policeStation ? "policeStation"
      : courthouse ? "courthouse"
      : clinic ? "clinic"
      : library ? "library"
      : classroom ? "classroom"
      : mall ? "mall"
      : office ? "officeLobby"
      : null
    );

    // Dynamic Procedural Interior Assignment (inspired by designer-home):
    // For unnamed OSM buildings within 280m of the player, deterministically assign
    // a rich interior layout & localized GBA venue name based on building kind, height, and hash!
    let finalName = rawName.trim();
    if (!layout && dist <= 280) {
      let h = 0;
      for (let i = 0; i < building.id.length; i++) h = (h * 31 + building.id.charCodeAt(i)) | 0;
      const seed = Math.abs(h);
      if (building.kind === "office" || building.height >= 42) {
        layout = "officeLobby";
        if (!finalName) finalName = ["湾区科创大厦大堂", "前海跨境金融中心", "粤海智能总部大厦", "滨海云端写字楼"][seed % 4]!;
      } else if (building.kind === "commercial") {
        const commLayouts: CommercialLayout[] = ["restaurant", "cafe", "market", "gym", "ktv", "hotel", "cinema", "teahouse", "mall"];
        layout = commLayouts[seed % commLayouts.length]!;
        if (!finalName) {
          const defaultNames: Record<string, string> = {
            restaurant: "顺德猛火烧腊茶楼",
            cafe: "湾区手冲精品咖啡馆",
            market: "24H 智慧生鲜便利超市",
            gym: "湾区铁馆 24H 健身搏击俱乐部",
            ktv: "霓虹港风 Livehouse & KTV",
            hotel: "海湾五星行政大酒店",
            cinema: "湾区 IMAX 激光巨幕影城",
            teahouse: "岭南博古非遗茶室",
            mall: "潮流里商业中心中庭",
          };
          finalName = defaultNames[layout] ?? "湾区商业空间";
        }
      } else if (building.kind === "public") {
        const pubLayouts: CommercialLayout[] = ["clinic", "library", "classroom", "policeStation", "courthouse", "dojo"];
        layout = pubLayouts[seed % pubLayouts.length]!;
        if (!finalName) {
          const defaultNames: Record<string, string> = {
            clinic: "湾区三甲全科医疗中心",
            library: "24H 城市人文书房",
            classroom: "湾区科创公开课讲堂",
            policeStation: "湾区智慧警务联防指挥中心",
            courthouse: "湾区跨境商事审判庭",
            dojo: "岭南咏春洪拳国术馆",
          };
          finalName = defaultNames[layout] ?? "公共服务中心";
        }
      } else if (building.kind === "residential" && seed % 2 === 0) {
        // 50% of nearby residential buildings have enterable ground-floor shops or model apartments!
        const resLayouts: CommercialLayout[] = ["apartment", "cafe", "market", "teahouse", "dojo", "gym"];
        layout = resLayouts[seed % resLayouts.length]!;
        if (!finalName) {
          const defaultNames: Record<string, string> = {
            apartment: "湾区精装样板住宅（全屋户型）",
            cafe: "街坊社区手作糖水咖啡铺",
            market: "社区便民生活超市",
            teahouse: "岭南街坊工夫茶叙轩",
            dojo: "社区咏春木人桩武馆",
            gym: "社区 24H 智慧健身舱",
          };
          finalName = defaultNames[layout] ?? "社区生活空间";
        }
      }
    }

    if (!layout || !finalName) return [];

    // Dynamically scale room dimensions from the building's real OSM footprint area
    // (inspired by designer-home's proportional room scaling: baseW/baseD -> userW/userD)
    const area = Math.max(80, Math.min(480, buildingAreaM2(building)));
    const scale = Math.max(0.92, Math.min(1.32, Math.sqrt(area / 180)));
    const baseSize = layout === "mall" || layout === "cinema" ? { w: 21, d: 16, h: 5.3 }
      : layout === "hotel" || layout === "restaurant" || layout === "clinic" || layout === "library" || layout === "officeLobby" || layout === "courthouse" || layout === "policeStation" ? { w: 16, d: 12, h: 3.8 }
      : layout === "market" || layout === "gym" || layout === "ktv" || layout === "dojo" || layout === "apartment" ? { w: 15, d: 11.5, h: 3.65 }
      : { w: 12.5, d: 9.5, h: 3.4 };
    const size = {
      w: Math.round(baseSize.w * scale * 10) / 10,
      d: Math.round(baseSize.d * scale * 10) / 10,
      h: baseSize.h,
    };
    const role = layout === "cafe" || layout === "market" || layout === "mall" || layout === "restaurant" || layout === "teahouse" ? "shop" : "lobby";
    return [{ ...entrance, id: `commercial:${building.id}`, name: finalName, role, layout, size }];
  }).concat(
    // Inject walkable front-door [E] / click-to-enter entrances for ALL 11-city bespoke pack100 buildings
    // (malls, supermarkets, hospitals, hotels, offices, apartments, HSR/airport/metro hubs, schools, theaters)
    GBA_ICONIC_PACK70_SITES.flatMap((site): EnterableDef[] => {
      if (Math.abs(site.x - focus.x) > 640 || Math.abs(site.z - focus.z) > 640) return [];
      const nm = site.name;
      const layout: CommercialLayout | null =
        /深圳北站|高铁|火车站|西九龙|广州南站/i.test(nm) ? "szNorthHsr"
        : /机场|航站楼|T3/i.test(nm) ? "baoanAirportT3"
        : /地铁|坪洲站/i.test(nm) ? "metroHubHall"
        : /汽车站|客运站/i.test(nm) ? "busTerminal"
        : /医院|诊所|卫生院/i.test(nm) ? "clinic"
        : /幼儿园|学校|中学|大学|书院/i.test(nm) ? "classroom"
        : /大剧院|演艺|日月贝|音乐厅/i.test(nm) ? "worldTheater"
        : /山姆|盒马|开市客|Costco|超市|农贸市场|永旺|万家|永辉|卜蜂莲花|超级市场|City'super/i.test(nm) ? "market"
        : /购物中心|大仟里|万达|万象|壹方城|华发商都|天河城|大融城|新都汇|华贸|国贸城|敏捷广场|富华里|新八佰伴|港惠|岭南站|汇一城|海港城|星湖一方|官也街/i.test(nm) ? "mall"
        : /酒店|豪生|威尼斯人|伦敦人|新葡京|度假村/i.test(nm) ? "hotel"
        : /腾讯|企鹅岛|大疆|天空之城|华为|科技/i.test(nm) ? "techOffice"
        : /财富港|中心|大厦|总部|国际|金融|大楼/i.test(nm) ? "officeLobby"
        : /公寓|新村|雅居|小区|花园|苑/i.test(nm) ? "apartment"
        : null;
      if (!layout) return [];
      const dist = Math.hypot(site.x - focus.x, site.z - focus.z);
      if (dist > 620) return [];
      const doorRadius = Math.min(82, Math.max(26, (site.span || 56) * 0.68));
      const size =
        layout === "baoanAirportT3" ? { w: 30, d: 22, h: 10.0 }
        : layout === "szNorthHsr" ? { w: 28, d: 22, h: 9.5 }
        : layout === "metroHubHall" ? { w: 22, d: 16, h: 5.5 }
        : layout === "mall" || layout === "worldTheater" ? { w: 23, d: 17, h: 5.5 }
        : layout === "clinic" || layout === "classroom" || layout === "busTerminal" || layout === "hotel" || layout === "techOffice" || layout === "officeLobby" ? { w: 18, d: 14, h: 4.6 }
        : layout === "market" ? { w: 18, d: 13.5, h: 4.1 }
        : { w: 16, d: 12, h: 3.8 };
      return [{
        id: `commercial:pack:${site.id}`,
        name: site.name,
        role: layout === "market" || layout === "mall" ? "shop" : "lobby",
        layout,
        door: { x: site.x, y: 0, z: site.z },
        doorRadius,
        normal: { x: 0, z: 1 },
        size,
      }];
    }),
  );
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
  city?: SliceCity;
  ledger: SliceLedger;
  job: OfficeJob;
  needs: Needs;
  task: DeliveryTask;
  shop: Shop;
  home: HomeState;
  market: NightMarket | null;
  urbanLife?: GbaUrbanLife | null;
  livingDiorama?: LivingDioramaSystem | null;
  npcs: NpcGroup | null;
  pets: Pets | null;
  interiors: Interiors | null;
  vehicle: VehicleController | null;
  character: CharacterController | null;
  playerActor?: CharacterActor | null;
  switchHeroVariant?: (variant: CharacterVariant) => Promise<void>;
  applyHeroIdentity?: (lifePathId: string) => Promise<void>;
  applyHeroCustomization?: (cfg: CharacterCustomization) => Promise<void>;
  respawnPlayer?: (x: number, z: number, groundY?: number) => void;
  constructionZones?: ConstructionZonesSystem | null;
  scenicAttractions?: ScenicAttractionsSystem | null;
  scenicPhysicalWorld?: ScenicPhysicalWorldSystem | null;
  aviationAndSports?: AviationAndSportsSystem | null;
  groundHeightAt?: (x: number, z: number) => number;
  teleportTo?: (x: number, z: number, floorY?: number) => void;
  findOutdoorVenue?: (mode: "camping" | "beach_concert" | "wild_fishing" | "scuba_diving", origin: OutdoorPoint) =>
    Promise<(OutdoorPoint & { yaw: number; returnPoint?: OutdoorPoint }) | null>;
  findClearVenueAnchor?: (x: number, z: number, clearance?: number) => { x: number; z: number };
  interactCamping?: () => string | null;
  sitAtCampTable?: () => boolean;
  toggleCampZipper?: (force?: boolean) => { zipped: boolean; toast: string } | null;
  toggleCampBed?: () => { lying: boolean; toast: string } | null;
  sitOnNearestBench?: () => "seated" | "stood" | "none";
  rigKind: string;
  startPassenger?(kind: TripKind, stops: TripStop[], fare: number, arrive?: () => void): Promise<boolean>;
  /** Direct 3D cabin interior ride (metro/bus/taxi/ferry/plane) launched from the 🚆 乘车 Transit Planner. */
  startTransitRide?(kind: TripKind, stops: TripStop[], fare: number, arrive?: () => void): Promise<boolean>;
  skipPassenger?(): void;
  nearbyBusStop?(): BusStop | null;
  busDestinations?(stop: BusStop): (BusStop & { route?: string })[];
  queueBus?(from: BusStop, to: BusStop): boolean;
  boardBus?(player: Vec3Like): boolean;
  busWaiting?(): boolean;
  enterMetroStation?(): boolean;
  /** Direct 1-click entry into curated home-designer interior film sets. */
  enterFilmSet?(preset: { id: string; name: string; layout: CommercialLayout; role: "office" | "shop" | "lobby" | "home"; w: number; d: number; h: number }): boolean;
  /** GTA-style carjacking of the nearest ambient NPC vehicle within 6.2 m. */
  hijackNearestCar?(pos: { x: number; z: number }): { label: string } | null;
  resetVehicleDamage?(): void;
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
  autopilot: boolean;
  autopilotLabel: string;
  autopilotRemainingM: number;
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

function nearestDestinationForPos(x: number, z: number) {
  // Shenzhen spans west-to-east from Bao'an through Nanshan/Futian/Yantian all the way to Dapeng
  // Peninsula (Yangmeikeng / Luzui at x≈+63km, z≈+2km). Guard this corridor so Dapeng is always "深圳".
  if (x >= -15_000 && x <= 72_000 && z >= -24_000 && z <= (x > 28_000 ? 13_500 : 5_500)) {
    return INTERCITY_DESTINATIONS.find((d) => d.id === "sz") ?? INTERCITY_DESTINATIONS[0]!;
  }
  return INTERCITY_DESTINATIONS.reduce((best, item) =>
    (item.x - x) ** 2 + (item.z - z) ** 2 < (best.x - x) ** 2 + (best.z - z) ** 2 ? item : best,
    INTERCITY_DESTINATIONS[0]!,
  );
}

function nearPoint(p: Vec3Like, q: Vec3Like, r: number): boolean {
  return Math.hypot(p.x - q.x, p.z - q.z) <= r;
}

/** Use Neural human TTS (/api/tts) with de-stuttered, novelty-filtered Web Speech fallback. */
function speakNpcLine(npcs: NpcGroup, id: string, line: string, speakerName?: string, cityId?: string): void {
  if (!line || !soundOn()) return;
  const duration = Math.max(1.4, Math.min(10, line.length / 4.2));
  npcs.speak(id, duration);
  const locale = cityId === "hk" || cityId === "mo" ? "zh-HK" : "zh-CN";
  speakChineseLine(line, { speakerName, locale, rate: 1.04 });
}

// ---------------------------------------------------------------------------
// World2App
// ---------------------------------------------------------------------------

export function World2App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stickRef = useRef({ x: 0, y: 0 });
  const gameRef = useRef<GameRef | null>(null);
  const outdoorStartRequest = useRef(0);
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
  const openAtlas = (detail: boolean | "streets" | "aerial" | "bay" = true) => {
    setAtlasView(typeof detail === "string" ? detail : detail ? "streets" : "aerial");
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
  const [liveSyncEnabled, setLiveSyncEnabled] = useState<boolean>(() => {
    try {
      const raw = window.localStorage.getItem("world2-live-sync-v1");
      if (raw === "false") return false;
    } catch {
      // Ignore storage errors
    }
    return true;
  });
  const liveSyncRef = useRef(liveSyncEnabled);
  liveSyncRef.current = liveSyncEnabled;
  const [liveWeather, setLiveWeather] = useState<GbaLiveWeather | null>(null);
  const setRainDirectRef = useRef<(rain: boolean, silent?: boolean) => void>(() => {});
  const setHourSilentRef = useRef<(hour: number) => void>(() => {});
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
    autopilot: false,
    autopilotLabel: "待命",
    autopilotRemainingM: 0,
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
  const [mallCart, setMallCart] = useState<Record<string, number>>({});
  const [tastedStoreIds, setTastedStoreIds] = useState<Record<string, boolean>>({});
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
  const [searchExpanded, setSearchExpanded] = useState(false);
  const [dismissedCardTitle, setDismissedCardTitle] = useState<string | null>(null);
  const [buildingDisplayMode, setBuildingDisplayMode] = useState<"full" | "partial">(() => {
    try {
      const raw = window.localStorage.getItem("world2-building-display-v2");
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed?.mode === "partial" ? "partial" : "full";
    } catch {
      return "full";
    }
  });
  const [partialLayers, setPartialLayers] = useState<{
    landmarks: boolean;
    kitBuildings: boolean;
    proBlocks: boolean;
    rooftopSigns: boolean;
    shopSigns: boolean;
  }>(() => {
    try {
      const raw = window.localStorage.getItem("world2-building-display-v2");
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed?.layers && typeof parsed.layers === "object") {
        return {
          landmarks: parsed.layers.landmarks !== false,
          kitBuildings: Boolean(parsed.layers.kitBuildings),
          proBlocks: parsed.layers.proBlocks !== false,
          rooftopSigns: parsed.layers.rooftopSigns !== false,
          shopSigns: Boolean(parsed.layers.shopSigns),
        };
      }
    } catch {
      // Ignore storage errors
    }
    return { landmarks: true, kitBuildings: true, proBlocks: true, rooftopSigns: true, shopSigns: false };
  });
  const [proBlocksManifest, setProBlocksManifest] = useState<ProBlocksManifest | null>(null);
  const importCustomGlbRef = useRef<(file: File, heightM: number) => Promise<boolean>>(async () => false);
  const removeCustomGlbRef = useRef<(id: string) => void>(() => {});
  const customGlbInputRef = useRef<HTMLInputElement | null>(null);
  const [customGlbHeightM, setCustomGlbHeightM] = useState(65);
  const [savedCustomGlbs, setSavedCustomGlbs] = useState<SavedCustomGlbMeta[]>([]);
  useEffect(() => {
    void loadProBlocksManifest().then(setProBlocksManifest);
  }, []);
  const [partialMenuOpen, setPartialMenuOpen] = useState(false);
  const [enabledCityPacks, setEnabledCityPacks] = useState<WorldRegionId[]>(() => {
    try {
      const raw = window.localStorage.getItem("world2-building-display-v2");
      const parsed = raw ? JSON.parse(raw) : null;
      if (Array.isArray(parsed?.cities) && parsed.cities.length > 0) return parsed.cities as WorldRegionId[];
    } catch {
      // Ignore storage errors
    }
    // Enable all 11 GBA cities on the same Shenzhen-grade Draco Pro Blocks path by default!
    return [...GBA_CITY_ORDER];
  });
  const [cachedCityPacks, setCachedCityPacks] = useState<Record<WorldRegionId, boolean>>(() => {
    const init = {} as Record<WorldRegionId, boolean>;
    for (const r of GBA_CITY_ORDER) init[r] = false;
    return init;
  });
  const [packDownloadState, setPackDownloadState] = useState<{
    active: boolean;
    target: string;
    pct: number;
  }>({ active: false, target: "", pct: 0 });
  const cityBuildingPacks = useMemo(() => getCityBuildingPacks(), []);
  const totalPackKb = useMemo(() => cityBuildingPacks.reduce((s, p) => s + p.estimatedKb, 0), [cityBuildingPacks]);
  const totalLandmarkCount = useMemo(() => cityBuildingPacks.reduce((s, p) => s + p.landmarkNames.length, 0), [cityBuildingPacks]);
  useEffect(() => {
    if (!partialMenuOpen) return;
    void inspectCachedCityPacks().then(setCachedCityPacks);
  }, [partialMenuOpen]);
  const buildingDisplayRef = useRef<{
    landmarks: boolean;
    kitBuildings: boolean;
    proBlocks: boolean;
    rooftopSigns: boolean;
    shopSigns: boolean;
    enabledRegions: Set<WorldRegionId> | null;
  }>({
    landmarks: true,
    kitBuildings: true,
    proBlocks: true,
    rooftopSigns: true,
    shopSigns: true,
    enabledRegions: null,
  });
  useEffect(() => {
    buildingDisplayRef.current =
      buildingDisplayMode === "full"
        ? { landmarks: true, kitBuildings: true, proBlocks: true, rooftopSigns: true, shopSigns: true, enabledRegions: null }
        : { ...partialLayers, enabledRegions: new Set<WorldRegionId>(enabledCityPacks) };
    try {
      window.localStorage.setItem(
        "world2-building-display-v2",
        JSON.stringify({ mode: buildingDisplayMode, layers: partialLayers, cities: enabledCityPacks }),
      );
    } catch {
      // Ignore storage errors
    }
  }, [buildingDisplayMode, partialLayers, enabledCityPacks]);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [searchHistory, setSearchHistory] = useState<Array<{ name: string; x: number; z: number; kind?: string; region: WorldRegionId }>>(() => {
    try {
      const raw = window.localStorage.getItem("world2-search-history-v1");
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.slice(0, 10) : [];
    } catch {
      return [];
    }
  });
  const recordSearchHistory = (place: { name: string; x: number; z: number; kind?: string }) => {
    setSearchHistory((prev) => {
      const entry = { name: place.name, x: place.x, z: place.z, kind: place.kind, region: regionId };
      const next = [entry, ...prev.filter((item) => !(item.name === entry.name && item.region === entry.region))].slice(0, 10);
      try {
        window.localStorage.setItem("world2-search-history-v1", JSON.stringify(next));
      } catch {
        // Ignore private-mode storage failures
      }
      return next;
    });
  };
  const clearSearchHistory = () => {
    setSearchHistory((prev) => {
      const next = prev.filter((item) => item.region !== regionId);
      try {
        window.localStorage.setItem("world2-search-history-v1", JSON.stringify(next));
      } catch {
        // Ignore private-mode storage failures
      }
      return next;
    });
  };
  type MapDestination = CityMapLabel;
  const [metroMapOpen, setMetroMapOpen] = useState(false);
  const [transitPlannerTarget, setTransitPlannerTarget] = useState<{ name: string; x: number; z: number } | null>(null);
  const [metroDestination, setMetroDestination] = useState<string | null>(null);
  const [regionalRail, setRegionalRail] = useState<MetroAccessData | null>(null);
  const [railSearch, setRailSearch] = useState("");
  const [placesMapOpen, setPlacesMapOpen] = useState(false);
  const [searchFocus, setSearchFocus] = useState(false);
  const [mapPlaces, setMapPlaces] = useState<MapDestination[]>([]);
  const [regionalMarks, setRegionalMarks] = useState<MapDestination[]>([]);
  const [waypoint, setWaypoint] = useState<MapDestination | null>(null);
  const waypointRef = useRef<MapDestination | null>(null);
  waypointRef.current = waypoint;
  const [cityNames, setCityNames] = useState<{ region: WorldRegionId; places: MapDestination[]; cells: ReadonlySet<string> }>();
  const [cityNamesFailed, setCityNamesFailed] = useState(false);
  const [guideMode, setGuideMode] = useState<RouteMode>("drive");
  const [routeStrategy, setRouteStrategy] = useState<RouteStrategy>("fastest");
  const [guideVersion, setGuideVersion] = useState(0);
  const [guide, setGuide] = useState<{ path: MapPoint[]; status: string; etaSec?: number }>({ path: [], status: "" });
  const trafficCongestionRef = useRef<(() => CongestionZone[]) | null>(null);
  const [cockpitControlsOpen, setCockpitControlsOpen] = useState(false);
  const [careerCollapsed, setCareerCollapsed] = useState(false);
  const [careerState, setCareerState] = useState<CareerChapterState>(() =>
    createCareerStoryLoop().snapshot({ money: 0, ridesCount: 0, autopilotMeters: 0, homeRented: false, furnitureCount: 0, civicHonor: 20 }),
  );
  const autopilotDistRef = useRef(0);
  const guidePathRef = useRef<MapPoint[]>([]);
  guidePathRef.current = guide.path;
  const liveRoadsRef = useRef<ReadonlyArray<{ kind: string; points: [number, number][] }>>([]);
  const isWaterRef = useRef<((x: number, z: number) => boolean) | null>(null);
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
  const pendingMetroWalkRef = useRef<{
    fromName: string;
    fromX: number;
    fromZ: number;
    toName: string;
    toX: number;
    toZ: number;
    target: { name: string; x: number; z: number };
    fare: number;
    summary: string;
    etaMin: number;
  } | null>(null);
  const changeContinuousForward = (active: boolean) => {
    continuousForwardRef.current = active;
    setContinuousForward(active);
  };
  const [fullscreen, setFullscreen] = useState(Boolean(document.fullscreenElement));
  const [hudCollapsed, setHudCollapsed] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [keybindsOpen, setKeybindsOpen] = useState(false);
  const [keyBindings, setKeyBindings] = useState<KeyBindingsMap>(() => getKeyBindings());
  const [rebindingAction, setRebindingAction] = useState<KeyActionId | null>(null);
  const [consoleUltra, setConsoleUltra] = useState(false);
  const [bloomStrengthUi, setBloomStrengthUi] = useState(0.42);
  const [weaponMenuOpen, setWeaponMenuOpen] = useState(false);
  const [filmSetMenuOpen, setFilmSetMenuOpen] = useState(false);
  const streetBuffRef = useRef<{ label: string; until: number; dmgMult: number; defMult: number } | null>(null);
  const [careerXp, setCareerXp] = useState<Record<string, number>>(() => {
    try { return JSON.parse(window.localStorage.getItem("gba_career_xp_v1") ?? "{}") as Record<string, number>; } catch { return {}; }
  });
  const [tradePrices, setTradePrices] = useState<Record<string, number>>(() =>
    Object.fromEntries(GBA_TRADE_GOODS.map((g) => [g.id, g.basePrice])),
  );
  const [tradeBag, setTradeBag] = useState<Record<string, { qty: number; avgCost: number }>>(() => {
    try { return JSON.parse(window.localStorage.getItem("gba_trade_bag_v1") ?? "{}") as Record<string, { qty: number; avgCost: number }>; } catch { return {}; }
  });
  const [climateEventId, setClimateEventId] = useState<GbaClimateEvent["id"]>("sunny");
  const activeClimate = useMemo(() => GBA_CLIMATE_EVENTS.find((c) => c.id === climateEventId) ?? GBA_CLIMATE_EVENTS[0]!, [climateEventId]);
  const [ownedPropertyId, setOwnedPropertyId] = useState<string>(() => {
    try { return window.localStorage.getItem("gba_owned_property_v1") ?? "village_room"; } catch { return "village_room"; }
  });
  const [rewardedAdSec, setRewardedAdSec] = useState(0);
  const [cityBillboardAd, setCityBillboardAd] = useState<{ text: string; sponsor: string }>(() => {
    try {
      const saved = window.localStorage.getItem("gba_city_billboard_ad_v1");
      if (saved) return JSON.parse(saved) as { text: string; sponsor: string };
    } catch { /* ignore */ }
    return { sponsor: "筑雅 ZHUYA 3D 家装", text: "🏡 免费 AI 户型设计 + 17 套高清样板房一键搬进湾区人生 · 点击 ✨商店 投放你的全城广告" };
  });
  const [adDraft, setAdDraft] = useState("");
  const startRewardedAd = () => {
    if (rewardedAdSec > 0) return;
    setRewardedAdSec(5);
    const timer = window.setInterval(() => {
      setRewardedAdSec((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          const game = gameRef.current;
          if (game) {
            game.ledger.credit(300);
            game.needs.rest();
            game.needs.rest();
            setHud((h) => ({ ...h, money: game.ledger.money, energy: game.needs.energy, toast: "🎬 激励广告播放完成！获品牌赞助创业金 +¥300 · 精力全满！" }));
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };
  const refreshTradeMarket = () => {
    setTradePrices((prev) => {
      const next: Record<string, number> = {};
      for (const g of GBA_TRADE_GOODS) {
        const cur = prev[g.id] ?? g.basePrice;
        const delta = (Math.random() - 0.48) * (g.maxPrice - g.minPrice) * 0.34;
        next[g.id] = Math.round(Math.max(g.minPrice, Math.min(g.maxPrice, cur + delta)));
      }
      return next;
    });
  };
  const [heroVariant, setHeroVariant] = useState<CharacterVariant>(PLAYER_HERO_VARIANT);
  const [constructionModalOpen, setConstructionModalOpen] = useState(false);
  const [constructionSites, setConstructionSites] = useState<ConstructionSiteInfo[]>([]);
  const [scenicModalOpen, setScenicModalOpen] = useState(false);
  const [scenicInitialSpot, setScenicInitialSpot] = useState<ScenicTicketSpec | null>(null);
  const [nearbyTicketSpot, setNearbyTicketSpot] = useState<ScenicTicketSpec | null>(null);
  const nearbyTicketSpotRef = useRef<ScenicTicketSpec | null>(null);
  const [playerStance, setPlayerStance] = useState<"stand" | "crouch" | "prone">("stand");
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== "e" && ev.key !== "E") return;
      const tag = (ev.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const spot = nearbyTicketSpotRef.current;
      if (!spot) return;
      ev.preventDefault();
      setScenicInitialSpot(spot);
      setScenicModalOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const [annualPassOwned, setAnnualPassOwned] = useState<boolean>(() => hasGbaAnnualPass());
  const [scenicStamps, setScenicStamps] = useState<string[]>(() => loadCompletedScenicStamps());
  const [activeUniqueScenic, setActiveUniqueScenic] = useState<{ spotId: string; doneSteps: string[] } | null>(null);
  const activeUniqueScenicRef = useRef<{ spotId: string; doneSteps: string[] } | null>(null);
  const [scenicCheckpoints, setScenicCheckpoints] = useState<PhysicalCheckpointState[]>([]);
  const advanceUniqueScenicStep = useCallback((spotId: string, stepId: string) => {
    const cur = activeUniqueScenicRef.current;
    if (!cur || cur.spotId !== spotId) return;
    if (cur.doneSteps.includes(stepId)) return;
    const exp = SCENIC_UNIQUE_EXPERIENCES[spotId];
    if (!exp) return;
    const stepIdx = exp.steps.findIndex((s) => s.id === stepId);
    const step = exp.steps[stepIdx];
    if (!step) return;
    const nextDone = [...cur.doneSteps, stepId];
    const nextState = { spotId, doneSteps: nextDone };
    activeUniqueScenicRef.current = nextState;
    setActiveUniqueScenic(nextState);
    const g = gameRef.current;
    g?.scenicPhysicalWorld?.markStepCompleted(stepId);
    sfx("chime");
    g?.playerActor?.playGesture?.(stepIdx === 0 ? "wave" : stepIdx === 1 ? "cheer" : "clap");
    if (nextDone.length >= exp.steps.length) {
      const updatedStamps = markScenicStampCompleted(exp.spotId);
      setScenicStamps(updatedStamps);
      if (g) {
        g.ledger.credit(exp.rewardYuan);
        g.needs.enjoy(0, exp.rewardMood);
        g.needs.rest();
        const p = g.playerActor?.group.position;
        if (p) g.scenicPhysicalWorld?.launchCompletionLanterns({ x: p.x, y: p.y, z: p.z });
      }
      setHud((h) => ({
        ...h,
        money: g?.ledger.money ?? h.money,
        mood: g?.needs.mood ?? h.mood,
        energy: g?.needs.energy ?? h.energy,
        toast: `${exp.completionToast} · +¥${exp.rewardYuan}（11城收集 ${updatedStamps.length}/46）`,
      }));
    } else {
      setHud((h) => ({ ...h, toast: step.actionToast }));
    }
  }, []);
  const [ticketQueueState, setTicketQueueState] = useState<{
    spec: ScenicTicketSpec;
    remainingSec: number;
    totalSec: number;
    peopleAhead: number;
  } | null>(null);
  const ticketQueueTimerRef = useRef<number | null>(null);
  const [parkPhotos, setParkPhotos] = useState<ParkPhoto[]>([]);
  const [parkClips, setParkClips] = useState<ParkClip[]>([]);
  const [parkExportDir, setParkExportDir] = useState<string | null>(null);
  useEffect(() => {
    void parkExportDirectory().then(setParkExportDir);
  }, []);
  const [parkAlbumOpen, setParkAlbumOpen] = useState(false);
  const [wowBarExpanded, setWowBarExpanded] = useState(false);
  const [show3DLabels, setShow3DLabels] = useState(true);
  const [parkFlash, setParkFlash] = useState(false);
  const [wowTouring, setWowTouring] = useState(false);
  const wowTourRef = useRef(false);
  const photoFramingRef = useRef(false);
  const photoCamDistRef = useRef<number | null>(null);
  const photoSelfieRef = useRef(false);
  const selfieFacingRef = useRef(0);
  const takePhotoRef = useRef<() => void>(() => {});
  const photoSequenceRef = useRef(0);
  const [photoFraming, setPhotoFraming] = useState(false);
  const [photoSelfie, setPhotoSelfie] = useState(false);
  const [parkRecording, setParkRecording] = useState(false);
  const [, setParkRecordMs] = useState(0);
  const parkRecordingRef = useRef(false);
  const parkRecorderRef = useRef<CanvasRecorder | null>(null);
  const parkRecordStartedRef = useRef(0);
  const parkRecordPlaceRef = useRef("世界之窗园区");
  const finishParkRecordingRef = useRef<() => void>(() => {});
  const currentPhotoPlace = () => {
    const game = gameRef.current;
    const actor = game?.playerActor?.group;
    const inPark = actor ? isInsideWowReplicaPark(actor.position.x, actor.position.z) : false;
    return inPark
      ? nearestWowPhotoPlace(GBA_LANDMARK_SITES, actor?.position.x ?? 0, actor?.position.z ?? 0, hud.card?.title ?? null)
      : (hud.card?.title || "湾区街头");
  };
  const finishParkRecording = () => {
    const recorder = parkRecorderRef.current;
    if (!recorder) return;
    parkRecorderRef.current = null;
    parkRecordingRef.current = false;
    setParkRecording(false);
    setParkRecordMs(0);
    gameRef.current?.scene?.setFrameGrabber(null);
    const place = parkRecordPlaceRef.current;
    const takenAt = parkRecordStartedRef.current;
    void recorder.stop().then(({ blob, mime, durationMs, poster }) => {
      if (blob.size < 2000 || durationMs < 450) {
        setHud((h) => ({ ...h, toast: "🎬 录像太短，请再录一段" }));
        return;
      }
      const clip: ParkClip = {
        id: `clip-${takenAt}`,
        place,
        takenAt,
        durationMs,
        url: URL.createObjectURL(blob),
        mime,
        blob,
        poster,
      };
      setParkClips((list) => {
        const next = [clip, ...list].slice(0, PARK_CLIP_LIMIT);
        for (const dropped of list) {
          if (!next.includes(dropped)) releaseParkClip(dropped);
        }
        return next;
      });
      setParkAlbumOpen(true);
      const filename = parkClipFilename(place, takenAt, mime);
      void saveParkFile(blob, filename).then((path) => {
        setParkClips((list) => list.map((item) => item.id === clip.id ? { ...item, savedPath: path } : item));
        setHud((h) => ({ ...h, toast: `🎬 视频已保存：${path}` }));
      }).catch(() => {
        setHud((h) => ({ ...h, toast: "🎬 录像在相册里，但没有写进下载文件夹" }));
      });
    }).catch(() => {
      setHud((h) => ({ ...h, toast: "🎬 录像没有保存下来，请再试一次" }));
    });
  };
  finishParkRecordingRef.current = finishParkRecording;
  const applyPhotoLook = (selfie: boolean) => {
    if (selfie && !photoSelfieRef.current) selfieFacingRef.current = gameRef.current?.scene?.getCameraYaw() ?? 0;
    photoSelfieRef.current = selfie;
    setPhotoSelfie(selfie);
    const game = gameRef.current;
    game?.scene?.setPhotoLook(selfie ? "selfie" : "scene");
    const actor = game?.playerActor;
    if (actor?.group) actor.group.visible = selfie;
    actor?.stopGesture?.();
    actor?.setSelfiePose?.(selfie);
  };
  const enterPhotoFraming = () => {
    const game = gameRef.current;
    const scene = game?.scene;
    if (!scene || hud.driving || hud.inside) return;
    if (!photoFramingRef.current) photoCamDistRef.current = scene.getStreetCameraDistance();
    photoFramingRef.current = true;
    setPhotoFraming(true);
    applyPhotoLook(false);
    setEmoteMenuOpen(false);
  };
  const _exitPhotoFraming = () => {
    if (parkRecordingRef.current) finishParkRecordingRef.current();
    const game = gameRef.current;
    const scene = game?.scene;
    if (photoCamDistRef.current != null && scene) {
      scene.setStreetCameraDistance(photoCamDistRef.current);
      photoCamDistRef.current = null;
    }
    scene?.setPhotoLook(null);
    scene?.setAimZoom?.(false);
    game?.playerActor?.setSelfiePose?.(false);
    if (game?.playerActor?.group) game.playerActor.group.visible = true;
    photoSelfieRef.current = false;
    setPhotoSelfie(false);
    photoFramingRef.current = false;
    setPhotoFraming(false);
  };
  void _exitPhotoFraming;
  const toggleParkRecording = () => {
    if (parkRecordingRef.current) {
      finishParkRecording();
      return;
    }
    const game = gameRef.current;
    const scene = game?.scene;
    const canvas = scene?.renderer.domElement;
    if (!scene || !canvas || hud.driving || hud.inside) return;
    if (!photoFramingRef.current) enterPhotoFraming();
    const place = currentPhotoPlace();
    const recorder = startCanvasRecorder(canvas, `${photoSelfieRef.current ? "自拍" : "风景"} · ${place}`);
    if (!recorder) {
      setHud((h) => ({ ...h, toast: "🎬 当前浏览器不能录下画面" }));
      return;
    }
    parkRecordPlaceRef.current = place;
    parkRecordStartedRef.current = Date.now();
    parkRecorderRef.current = recorder;
    parkRecordingRef.current = true;
    setParkRecording(true);
    setParkRecordMs(0);
    scene.setFrameGrabber((frame) => {
      if (parkRecorderRef.current === recorder) recorder.grab(frame);
    });
    setHud((h) => ({ ...h, toast: "🎬 正在录像：拖动环绕、滚轮推拉都会录进去，再点一次停止" }));
  };
  useEffect(() => {
    if (!parkRecording) return;
    const id = window.setInterval(() => {
      const ms = Date.now() - parkRecordStartedRef.current;
      setParkRecordMs(ms);
      if (ms >= PARK_CLIP_MAX_MS) finishParkRecordingRef.current();
    }, 200);
    return () => window.clearInterval(id);
  }, [parkRecording]);
  takePhotoRef.current = () => {
    const scene = gameRef.current?.scene;
    if (!scene || !photoFramingRef.current) return;
    const spot = currentPhotoPlace();
    const place = photoSelfieRef.current ? `自拍 · ${spot}` : spot;
    scene.captureNextFrame((frame) => {
      if (!frame) {
        setHud((h) => ({ ...h, toast: "📸 这一帧没拍下来，请再试一次" }));
        return;
      }
      const takenAt = Date.now();
      void composeParkPhoto(frame, place, new Date(takenAt)).then((png) => {
        const id = `${takenAt}-${++photoSequenceRef.current}`;
        setParkPhotos((list) => [{ id, place, takenAt, png }, ...list].slice(0, 24));
        setParkFlash(true);
        window.setTimeout(() => setParkFlash(false), 160);
        setParkAlbumOpen(true);
        void saveParkFile(png, parkPhotoFilename(place, takenAt)).then((path) => {
          setParkPhotos((list) => list.map((item) => item.id === id ? { ...item, savedPath: path } : item));
          setHud((h) => ({ ...h, toast: `📸 照片已保存：${path}` }));
        }).catch(() => {
          setHud((h) => ({ ...h, toast: "📸 照片在相册里，但没有写进下载文件夹" }));
        });
      }).catch(() => {
        setHud((h) => ({ ...h, toast: "📸 照片生成失败，请再试一次" }));
      });
    });
  };
  const [scenicSnap, setScenicSnap] = useState<ScenicSnapshot>({
    rideMode: "none",
    entryPhase: "none",
    heldTicket: null,
    queueAheadCount: 0,
    rideSpeedKmh: 0,
    rideAltitudeM: 0,
    hikeProgressPct: 0,
    hikePeakName: "",
    hikeSummitReached: false,
    hikeSlopeDeg: 0,
    hikeFreeRoam: false,
    fishingPhase: "idle",
    activeLifeAction: null,
    tipsyLevel: 0,
  });
  const [gameDay, setGameDay] = useState<number>(() => Math.max(1, loadWorld2Save().gameDay ?? legacyDayNumber()));
  const gameDayRef = useRef<number>(gameDay);
  gameDayRef.current = gameDay;
  const advanceGameDay = useCallback((delta = 1, notify = true) => {
    if (delta <= 0) return;
    const nextDay = gameDayRef.current + delta;
    gameDayRef.current = nextDay;
    setGameDay(nextDay);
    if (notify) {
      setHud((h) => ({ ...h, toast: `🌅 新的一天！大湾区生活进入第 ${nextDay} 天` }));
    }
  }, []);
  const [playerProfile, setPlayerProfile] = useState<PlayerProfile>(() => loadPlayerProfile());
  const playerProfileRef = useRef<PlayerProfile>(playerProfile);
  playerProfileRef.current = playerProfile;
  const [characterStudioMode, setCharacterStudioMode] = useState<"create" | "profile">(() =>
    playerProfile.created ? "profile" : "create",
  );
  const [characterStudioOpen, setCharacterStudioOpen] = useState<boolean>(() => !playerProfile.created);
  const [interiorDirectoryOpen, setInteriorDirectoryOpen] = useState(false);
  const [homeDesignerOpen, setHomeDesignerOpen] = useState(false);
  const [homeBlueprint, setHomeBlueprint] = useState<HomeBlueprint>(() => loadHomeBlueprint());
  const [aviationModalOpen, setAviationModalOpen] = useState(false);
  const [avSnap, setAvSnap] = useState<AviationSportSnapshot>({
    mode: "none",
    altitudeM: 0,
    speedKmh: 0,
    score: 0,
    combo: 0,
    droneCameraActive: false,
    lastEventText: "",
  });
  const avKeysRef = useRef(new Set<string>());
  const scubaFrontCamera = useRef(false);
  const [campTentZipped, setCampTentZipped] = useState(false);
  const [campBbqMenuOpen, setCampBbqMenuOpen] = useState(false);
  const [concertMenuOpen, setConcertMenuOpen] = useState(false);
  const [campBedLying, setCampBedLying] = useState(false);
  const [qualityMenuOpen, setQualityMenuOpen] = useState(false);
  const [ultraBloomOn, setUltraBloomOn] = useState(false);
  const [graphicsQuality, setGraphicsQuality] = useState<GraphicsQualityPreset>(() => {
    try {
      const saved = localStorage.getItem("world2_graphics_quality");
      if (saved === "performance" || saved === "balanced" || saved === "high" || saved === "ultra" || saved === "supreme") return saved;
    } catch { /* ignore */ }
    return typeof window !== "undefined" && window.innerWidth < 900 ? "balanced" : "high";
  });
  const graphicsQualityRef = useRef<GraphicsQualityPreset>(graphicsQuality);
  graphicsQualityRef.current = graphicsQuality;
  const applyGraphicsQuality = (next: GraphicsQualityPreset) => {
    setGraphicsQuality(next);
    graphicsQualityRef.current = next;
    try { localStorage.setItem("world2_graphics_quality", next); } catch { /* ignore */ }
    gameRef.current?.scene2?.setQualityPreset?.(next);
    const desc: Record<GraphicsQualityPreset, string> = {
      performance: "⚡ 流畅画质（0.85× 渲染 · 关闭阴影，高帧率省电）",
      balanced: "⚖️ 标准画质（动态分辨率 · 阴影开启）",
      high: "🎨 高清画质（1.5× Retina 锐利渲染 · 阴影开启）",
      ultra: "✨ 极致电影画质（1.5× Retina 超采 · 全阴影 · 满血 120 FPS）",
      supreme: "👑 至臻原生画质（2.0× 原生 Retina · 动态稳帧 2.0×↔1.0×）",
    };
    setHud((h) => ({ ...h, toast: desc[next] }));
  };
  useEffect(() => {
    if (avSnap.mode !== "scuba_diving") scubaFrontCamera.current = false;
    if (avSnap.mode !== "camping") {
      setCampTentZipped(false);
      setCampBedLying(false);
    }
    if (avSnap.mode === "none") {
      avKeysRef.current.clear();
      return;
    }
    const isFlight =
      avSnap.mode === "airplane" ||
      avSnap.mode === "helicopter" ||
      avSnap.mode === "flying_car" ||
      avSnap.mode === "drone" ||
      avSnap.mode === "hot_air_balloon" ||
      avSnap.mode === "paraglider";
    const isMountedSurface =
      avSnap.mode === "kayak" ||
      avSnap.mode === "coastal_cycling" ||
      avSnap.mode === "skateboard" ||
      avSnap.mode === "roller_skates" ||
      avSnap.mode === "surfing" ||
      avSnap.mode === "skiing";
    const steeringKeys = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight"]);
    const onDown = (ev: KeyboardEvent) => {
      if (ev.target instanceof HTMLElement && ev.target.closest("input, textarea, select, [contenteditable=true]")) return;
      if (avSnap.mode === "beach_concert" && /^(Digit|Numpad)[1-8]$/.test(ev.code) && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        if (!ev.repeat) gameRef.current?.aviationAndSports?.playGuitarNote(Number(ev.code.slice(-1)) - 1);
        return;
      }
      if (avSnap.mode === "camping" && ev.code === "KeyE") {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        if (!ev.repeat) {
          const toast = gameRef.current?.interactCamping?.();
          setCampTentZipped(Boolean(gameRef.current?.aviationAndSports?.isCampTentZipped?.()));
          if (toast) setHud((h) => ({ ...h, toast }));
        }
        return;
      }
      if (avSnap.mode === "camping" && ev.code === "KeyL") {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        if (!ev.repeat) {
          const res = gameRef.current?.toggleCampBed?.();
          if (res) {
            setCampBedLying(res.lying);
            setHud((h) => ({ ...h, toast: res.toast }));
          }
        }
        return;
      }
      if (avSnap.mode === "camping" && ev.code === "KeyZ") {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        if (!ev.repeat) {
          const res = gameRef.current?.toggleCampZipper?.();
          if (res) {
            setCampTentZipped(res.zipped);
            setHud((h) => ({ ...h, toast: res.toast }));
          }
        }
        return;
      }
      if (avSnap.mode === "wild_fishing" && ["KeyA", "KeyD", "ArrowLeft", "ArrowRight"].includes(ev.code)) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        avKeysRef.current.add(ev.code);
        return;
      }
      if (avSnap.mode === "wild_fishing" && ev.code === "KeyB") {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        if (!ev.repeat) {
          gameRef.current?.aviationAndSports?.setWildFishingControl?.({ triggerBait: true });
          const snap = gameRef.current?.aviationAndSports?.snapshot();
          if (snap) {
            setAvSnap(snap);
            if (snap.lastEventText) setHud((h) => ({ ...h, toast: snap.lastEventText }));
          }
        }
        return;
      }
      if (avSnap.mode === "wild_fishing" && ev.code === "KeyE") {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        if (!ev.repeat) {
          gameRef.current?.aviationAndSports?.setWildFishingControl?.({ toggleRodStand: true });
          const snap = gameRef.current?.aviationAndSports?.snapshot();
          if (snap) {
            setAvSnap(snap);
            if (snap.lastEventText) setHud((h) => ({ ...h, toast: snap.lastEventText }));
          }
        }
        return;
      }
      if (avSnap.mode === "wild_fishing" && ev.code === "Space") {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        avKeysRef.current.add("Space");
        if (!ev.repeat) {
          const game = gameRef.current;
          const phase = game?.aviationAndSports?.snapshot().wildFishing?.phase;
          if (phase === "nibble" || phase === "bite" || phase === "waiting") {
            const res = game?.aviationAndSports?.triggerAction();
            if (res && game) {
              if (res.rewardYuan) game.ledger.credit(res.rewardYuan);
              if (res.rewardMood) game.needs.enjoy(0, res.rewardMood);
              setAvSnap(game.aviationAndSports.snapshot());
              if (res.toast) setHud((h) => ({ ...h, money: game.ledger.money, mood: game.needs.mood, toast: res.toast }));
            }
          }
        }
        return;
      }
      if (avSnap.mode === "hunting" && ["Space", "KeyR", "KeyC", "ArrowUp", "ArrowDown"].includes(ev.code)) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        avKeysRef.current.add(ev.code);
        return;
      }
      if (avSnap.mode === "scuba_diving" && ev.code === "KeyV") {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        if (!ev.repeat) scubaFrontCamera.current = !scubaFrontCamera.current;
        return;
      }
      if (avSnap.mode === "scuba_diving" && ["KeyQ", "KeyE", "KeyR", "KeyC"].includes(ev.code)) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        avKeysRef.current.add(ev.code);
        return;
      }
      if (avSnap.mode === "helicopter" && ev.code === "KeyG" && !ev.repeat) {
        const game = gameRef.current;
        if (game?.aviationAndSports) {
          const res = game.aviationAndSports.disembarkHelicopter?.();
          if (res) {
            ev.preventDefault();
            ev.stopImmediatePropagation();
            setAvSnap(game.aviationAndSports.snapshot());
            game.teleportTo?.(res.returnX, res.returnZ, res.returnFloorY);
            setHud((h) => ({ ...h, toast: res.toast }));
            return;
          }
        }
      }
      if (avSnap.mode === "none" && (ev.code === "KeyE" || ev.code === "KeyG") && !ev.repeat) {
        const game = gameRef.current;
        const p = game?.playerActor?.group.position;
        if (game?.aviationAndSports && p && game.aviationAndSports.isNearParkedHelicopter?.(p.x, p.y, p.z, 6.5)) {
          const res = game.aviationAndSports.boardParkedHelicopter?.();
          if (res) {
            ev.preventDefault();
            ev.stopImmediatePropagation();
            setAvSnap(game.aviationAndSports.snapshot());
            setHud((h) => ({ ...h, toast: res.toast }));
            return;
          }
        }
      }
      if (isFlight && (steeringKeys.has(ev.code) || ev.code === "Space" || ev.code === "KeyC" ||
          ev.code === "ShiftLeft" || ev.code === "ShiftRight" || ev.code === "KeyF" ||
          (avSnap.mode === "helicopter" && (ev.code === "KeyQ" || ev.code === "KeyE")))) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        if (ev.code !== "KeyF") {
          avKeysRef.current.add(ev.code);
          return;
        }
      } else if (isMountedSurface && steeringKeys.has(ev.code)) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        avKeysRef.current.add(ev.code);
        return;
      }
      if (ev.code === "Space") {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        if (!ev.repeat) {
          const game = gameRef.current;
          if (!game?.aviationAndSports) return;
          const res = game.aviationAndSports.triggerAction();
          if (res.rewardYuan) game.ledger.credit(res.rewardYuan);
          if (res.rewardMood) game.needs.enjoy(0, res.rewardMood);
          if (res.restoreEnergy) game.needs.rest();
          setAvSnap(game.aviationAndSports.snapshot());
          if (res.toast) setHud((h) => ({ ...h, money: game.ledger.money, mood: game.needs.mood, energy: game.needs.energy, toast: res.toast }));
        }
      } else if (ev.code === "KeyF") {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        if (!ev.repeat) {
          const game = gameRef.current;
          if (!game?.aviationAndSports) return;
          const res = avSnap.mode === "drone"
            ? game.aviationAndSports.triggerAction()
            : game.aviationAndSports.triggerSecondaryAction();
          if (res.rewardYuan) game.ledger.credit(res.rewardYuan);
          if (res.rewardMood) game.needs.enjoy(0, res.rewardMood);
          if (res.restoreEnergy) game.needs.rest();
          setAvSnap(game.aviationAndSports.snapshot());
          if (res.toast) setHud((h) => ({ ...h, money: game.ledger.money, mood: game.needs.mood, energy: game.needs.energy, toast: res.toast }));
        }
      }
    };
    const onUp = (ev: KeyboardEvent) => { avKeysRef.current.delete(ev.code); };
    const clearFlightInputs = () => avKeysRef.current.clear();
    window.addEventListener("keydown", onDown, true);
    window.addEventListener("keyup", onUp, true);
    window.addEventListener("blur", clearFlightInputs);
    return () => {
      window.removeEventListener("keydown", onDown, true);
      window.removeEventListener("keyup", onUp, true);
      window.removeEventListener("blur", clearFlightInputs);
      clearFlightInputs();
    };
  }, [avSnap.mode]);
  const [heroCustom, setHeroCustom] = useState<CharacterCustomization>(() => loadCharacterCustomization());
  useEffect(() => {
    const canSpaceBungee = scenicSnap.rideMode === "bungee" && scenicSnap.bungeeState === "ready";
    const canSpaceFish = scenicSnap.fishingPhase !== "idle";
    const canSpaceFw = scenicSnap.rideMode === "fireworks";
    if (!canSpaceBungee && !canSpaceFish && !canSpaceFw) return;
    const onSpace = (ev: KeyboardEvent) => {
      if (ev.code !== "Space") return;
      ev.preventDefault();
      const game = gameRef.current;
      if (!game?.scenicAttractions) return;
      if (canSpaceBungee) {
        const res = game.scenicAttractions.triggerBungeeJump?.();
        if (res?.ok) {
          setScenicSnap(game.scenicAttractions.snapshot());
          sfx("chime");
          setHud((h) => ({ ...h, toast: res.toast }));
        }
      } else if (canSpaceFish) {
        const res = game.scenicAttractions.reelFishingLine();
        if (res.caught && res.reward) {
          game.ledger.credit(res.reward);
          game.needs.enjoy(0, 18);
          sfx("chime");
        }
        setScenicSnap(game.scenicAttractions.snapshot());
        setHud((h) => ({ ...h, money: game.ledger.money, mood: game.needs.mood, toast: res.message }));
      } else if (canSpaceFw) {
        const res = game.scenicAttractions.launchCustomFirework?.("gold");
        if (res) {
          game.needs.enjoy(0, 6);
          sfx("chime");
          setHud((h) => ({ ...h, mood: game.needs.mood, toast: res.toast }));
        }
      }
    };
    window.addEventListener("keydown", onSpace);
    return () => window.removeEventListener("keydown", onSpace);
  }, [scenicSnap.rideMode, scenicSnap.bungeeState, scenicSnap.fishingPhase]);
  const [jailState, setJailState] = useState<{
    remainingSec: number;
    totalSec: number;
    bailAmount: number;
    stars: number;
    confiscatedCount: number;
  } | null>(null);
  const jailTimerRef = useRef<number | null>(null);
  const lastConfiscatedCountRef = useRef(0);
  const [equippedWeaponId, setEquippedWeaponId] = useState<GbaWeaponId>("wing_chun");
  const equippedWeapon = useMemo(() => GBA_WEAPONS.find((w) => w.id === equippedWeaponId) ?? GBA_WEAPONS[0]!, [equippedWeaponId]);
  const [ammoUi, setAmmoUi] = useState<{ ammo: number; maxAmmo: number; reloading: boolean }>({ ammo: 0, maxAmmo: 0, reloading: false });
  const [aiming, setAiming] = useState(false);
  const [playerHp, setPlayerHp] = useState(100);
  const playerHpRef = useRef(100);
  const [bleedFlash, setBleedFlash] = useState(0);
  const [hitMarker, setHitMarker] = useState<{ id: number; dmg: number; killed: boolean; headshot?: boolean; label: string } | null>(null);
  const hitstopUntilRef = useRef(0);
  const [combatCombo, setCombatCombo] = useState<{ count: number; until: number } | null>(null);
  const crosshairElRef = useRef<HTMLDivElement | null>(null);
  const lastAmmoUiSyncRef = useRef(0);
  const dodgeInvulnUntilRef = useRef(0);
  const triggerHeavyAttackRef = useRef<() => void>(() => {});
  const triggerDodgeRollRef = useRef<() => void>(() => {});
  const autoFireTimerRef = useRef<number | null>(null);
  const [dockExpanded, setDockExpanded] = useState(false);
  const [showTouchStick, setShowTouchStick] = useState(() =>
    typeof window !== "undefined" && Boolean(window.matchMedia?.("(pointer: coarse)").matches),
  );
  const [combatPadOpen, setCombatPadOpen] = useState(false);
  const [emoteMenuOpen, setEmoteMenuOpen] = useState(false);
  const [quickWeaponListOpen, setQuickWeaponListOpen] = useState(false);
  const [unarmedPeaceful, setUnarmedPeaceful] = useState(true);
  const [headlightMode, setHeadlightMode] = useState<"off" | "low" | "high">("low");
  const [wipersOn, setWipersOn] = useState(false);
  const [doorOpen, setDoorOpen] = useState(false);
  const vehicleControls = {
    headlights: () => {
      const mode = gameRef.current?.vehicle?.cycleHeadlights?.() ?? "low";
      setHeadlightMode(mode);
      setHud((h) => ({ ...h, toast: mode === "high" ? "🔦 已开启远光灯（高穿透强光束）" : mode === "low" ? "💡 已切换近光灯" : "🌑 已关闭车灯" }));
    },
    wipers: () => {
      const on = gameRef.current?.vehicle?.toggleWipers?.() ?? false;
      setWipersOn(on);
      setHud((h) => ({ ...h, toast: on ? "🌧️ 雨刮器已开启" : "🌧️ 雨刮器已关闭" }));
    },
    driverDoor: () => {
      const open = gameRef.current?.vehicle?.toggleDoor?.() ?? false;
      setDoorOpen(open);
      setHud((h) => ({ ...h, toast: open ? "🚪 车门已打开（车内迎宾灯亮起）" : "🚪 车门已关闭落锁" }));
    },
    vehicleRecovery: () => {
      const g = gameRef.current;
      if (!g?.vehicle) return;
      const p = g.vehicle.body.position();
      const route = guidePathRef.current;
      let bestX = p.x;
      let bestZ = p.z;
      let bestHeading = g.vehicle.body.heading();
      let found = false;
      if (route.length >= 2) {
        let bestD2 = Infinity;
        for (let i = 0; i < route.length - 1; i++) {
          const a = route[i]!;
          const b = route[i + 1]!;
          const d2 = (a[0] - p.x) ** 2 + (a[1] - p.z) ** 2;
          if (d2 < bestD2) {
            bestD2 = d2;
            bestX = a[0];
            bestZ = a[1];
            bestHeading = Math.atan2(b[1] - a[1], b[0] - a[0]);
            found = true;
          }
        }
      }
      if (!found) {
        bestX = p.x + Math.cos(bestHeading + Math.PI) * 6;
        bestZ = p.z + Math.sin(bestHeading + Math.PI) * 6;
      }
      g.vehicle.body.place(bestX, bestZ, bestHeading, g.scene?.groundHeightAt(bestX, bestZ) ?? 0);
      setCockpitControlsOpen(false);
      setHud((h) => ({ ...h, toast: "🛟 已将车辆一键脱困拉回畅通车道！" }));
    },
    horn: () => {
      const game = gameRef.current;
      const vehicle = game?.vehicle;
      if (!game || !vehicle?.driving) return;
      wakeSound();
      vehicle.honkHorn?.();
      if (vehicle.vehicleName.includes("警")) {
        game.ledger.credit(220);
        game.needs.enjoy(0, 20);
        setHud((h) => ({ ...h, money: game.ledger.money, mood: game.needs.mood, toast: "🚔 拉响警笛高频震慑！治安奖金 +¥220" }));
      } else if (vehicle.vehicleName.includes("出租")) {
        game.ledger.credit(85);
        game.needs.enjoy(0, 12);
        setHud((h) => ({ ...h, money: game.ledger.money, mood: game.needs.mood, toast: "🚕 顺路拉客送达目的地 · 车费 +¥85" }));
      }
    },
  };
  const [wastedState, setWastedState] = useState<{ countdown: number; hospital: string } | null>(null);
  const wastedRef = useRef(false);
  const triggerPlayerAttackRef = useRef<() => void>(() => {});
  const respawnAtHospitalRef = useRef<() => void>(() => {});
  const applyPlayerDamageRef = useRef<(amount: number, reason: string) => void>(() => {});
  const dispatchFiretruckRef = useRef<() => void>(() => {});
  const emergencyActionRef = useRef<{
    call110: () => void;
    call119: () => void;
    call120: () => void;
    callMilitary: () => void;
    clearWanted: () => void;
  }>({
    call110: () => {},
    call119: () => {},
    call120: () => {},
    callMilitary: () => {},
    clearWanted: () => {},
  });
  const [emergencyOpen, setEmergencyOpen] = useState(false);
  const [crowdSimCount, setCrowdSimCount] = useState(0);
  const [crowdSimAllCars, setCrowdSimAllCars] = useState(false);
  const crowdSimToggleRef = useRef<(count: number, allDriving?: boolean) => void>(() => {});
  const [crowdStats, setCrowdStats] = useState<RemoteCrowdStats>({
    totalPeers: 0,
    nearRiggedCount: 0,
    gpuInstancedCount: 0,
    gpuVehicleCount: 0,
    culledFarCount: 0,
    adaptiveNearCap: 10,
    simulatedCount: 0,
  });
  const [lawHud, setLawHud] = useState<CityLawSnapshot>({
    wantedStars: 0,
    wantedReason: null,
    evadeRemainingSec: 0,
    policeActiveCount: 0,
    militaryActiveCount: 0,
    fireActive: false,
    fireEngineDispatched: false,
    fireRemainingSec: 0,
    ambulanceActive: false,
    ambulanceEtaSec: 0,
    patrol110Active: false,
    escortActive: false,
    cuffsLocked: false,
  });
  const [dioramaModalOpen, setDioramaModalOpen] = useState(false);
  const [dioramaConfig, setDioramaConfig] = useState<DioramaConfig>(() => ({
    ...DEFAULT_DIORAMA_CONFIG,
    kit: { ...DEFAULT_DIORAMA_CONFIG.kit },
  }));
  const [railsExpanded] = useState(false);
  const [activeLifePathId, setActiveLifePathId] = useState<string>(GBA_LIFE_PATHS[0]!.id);
  const activeLifePath = useMemo(() => GBA_LIFE_PATHS.find((p) => p.id === activeLifePathId) ?? GBA_LIFE_PATHS[0]!, [activeLifePathId]);
  const [legacyPanel, setLegacyPanel] = useState<"tasks" | "phone" | "menu" | "feed" | "locals" | "chat" | "ranks" | "parties" | "gigs" | "career" | "lifepaths" | "stamps" | "store" | "guide" | null>(null);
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
  const [carpoolOffer, setCarpoolOffer] = useState<{
    passengerName: string;
    role: string;
    fare: number;
    targetDistM: number;
  } | null>(null);
  const [carpoolRide, setCarpoolRide] = useState<{
    passengerName: string;
    role: string;
    fare: number;
    targetDistM: number;
    drivenM: number;
    lastX: number;
    lastZ: number;
  } | null>(null);
  const carpoolRideRef = useRef(carpoolRide);
  carpoolRideRef.current = carpoolRide;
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
  const isMetroOperating = () => {
    const h = ((hourRef.current % 24) + 24) % 24;
    return h >= 6.0 && h < 23.5; // GBA Metro operating hours: 06:00 – 23:30
  };
  const _takeMetroToPlace = (target: { name: string; x: number; z: number }) => {
    setSearchFocus(false);
    setSearchExpanded(false);
    (document.activeElement as HTMLElement | null)?.blur();
    if (!isMetroOperating()) {
      const hh = String(Math.floor(((hourRef.current % 24) + 24) % 24)).padStart(2, "0");
      const mm = String(Math.floor((hourRef.current % 1) * 60)).padStart(2, "0");
      setHud((h) => ({
        ...h,
        toast: `🌙 当前 ${hh}:${mm}，地铁已停止营运（营运时间 06:00–23:30），夜间请使用 🤖 L4 智驾 或 ⚡ 直达`,
      }));
      return;
    }
    const game = gameRef.current;
    if (!game) return;
    const findNearestStation = (px: number, pz: number) => {
      let bestName: string | null = null;
      let bestStation: MapDestination | null = null;
      let bestD2 = Infinity;
      for (const [name, st] of metroStations) {
        const d2 = (st.x - px) ** 2 + (st.z - pz) ** 2;
        if (d2 < bestD2) { bestD2 = d2; bestName = name; bestStation = st; }
      }
      return bestName && bestStation ? { name: bestName, station: bestStation, dist: Math.sqrt(bestD2) } : null;
    };
    const fromSt = findNearestStation(livePose.x, livePose.z);
    const toSt = findNearestStation(target.x, target.z);
    if (!fromSt || !toSt) {
      setHud((h) => ({ ...h, toast: `🚇 附近暂无已接入地铁站，可改用 🤖 L4 智驾前往「${target.name}」` }));
      return;
    }
    if (fromSt.name === toSt.name) {
      setWaypoint({ name: target.name, x: target.x, z: target.z });
      setHud((h) => ({ ...h, toast: `🚇 「${target.name}」就在「${toSt.station.name}」附近，无需乘地铁，已为你标出路线` }));
      return;
    }
    if (game.vehicle?.driving) {
      game.vehicle.setAutopilot(false);
      game.vehicle.exit();
    }
    if (game.interiors?.inside) game.interiors.exit();
    const route = findStationRoute(cityId, fromSt.name, toSt.name);
    const fare = route?.fare ?? 5;
    const summary = route?.summary ?? `${fromSt.station.name} → ${toSt.station.name}`;
    const etaMin = Math.max(4, Math.round((route?.stations.length ?? 4) * 2.4));

    const completeMetroBoard = () => {
      if (game.ledger.money < fare) {
        setHud((h) => ({ ...h, toast: `余额不足 ¥${fare}，无法购买地铁票` }));
        return;
      }
      game.ledger.debit(fare);
      hourRef.current = (hourRef.current + etaMin / 60) % 24;
      const meta = loadMeta();
      bump(meta, "rides", 1);
      if (!meta.stamps.includes(toSt.name)) {
        meta.stamps.push(toSt.name);
        bump(meta, "stamps", 1);
      }
      saveMeta(meta);
      travelRef.current?.(toSt.station.x, toSt.station.z);
      const distAfter = Math.hypot(target.x - toSt.station.x, target.z - toSt.station.z);
      if (distAfter > 160) {
        setWaypoint({ name: target.name, x: target.x, z: target.z });
        setGuideMode("walk");
      } else {
        setWaypoint(null);
      }
      setHud((h) => ({
        ...h,
        money: game.ledger.money,
        toast: `🚇 已乘地铁抵达「${toSt.station.name}」（${summary} · 车费 ¥${fare}）${distAfter > 160 ? `，距「${target.name}」约 ${Math.round(distAfter)} 米` : `，已到「${target.name}」附近`}`,
      }));
    };

    // If not yet at the boarding metro station (> 48m away), route & auto-walk directly toward it!
    if (fromSt.dist > 48) {
      pendingMetroWalkRef.current = {
        fromName: fromSt.station.name,
        fromX: fromSt.station.x,
        fromZ: fromSt.station.z,
        toName: toSt.station.name,
        toX: toSt.station.x,
        toZ: toSt.station.z,
        target,
        fare,
        summary,
        etaMin,
      };
      setWaypoint({ name: `${fromSt.station.name}（进站乘车）`, x: fromSt.station.x, z: fromSt.station.z });
      setGuideMode("walk");
      game.scene?.setYaw(Math.atan2(fromSt.station.x - livePose.x, fromSt.station.z - livePose.z), false);
      changeContinuousForward(true);
      setHud((h) => ({
        ...h,
        toast: `🚇 正在赶往「${fromSt.station.name}」（距站 ${Math.round(fromSt.dist)} 米），到站自动进站乘车前往「${toSt.station.name}」`,
      }));
      return;
    }

    // Already at the boarding station: board immediately!
    pendingMetroWalkRef.current = null;
    completeMetroBoard();
  };
  void _takeMetroToPlace;
  const [regionId, setRegionId] = useState<GbaRegionId>(() => {
    const requested = new URLSearchParams(window.location.hash.split("?")[1] ?? "").get("region");
    if (INTERCITY_DESTINATIONS.some((destination) => destination.id === requested)) return requested as GbaRegionId;
    const saved = loadWorld2Save();
    if (saved.region) return saved.region;
    if (Number.isFinite(saved.x) && Number.isFinite(saved.z)) {
      return nearestDestinationForPos(saved.x!, saved.z!).id;
    }
    return cityId;
  });
  const regionIdRef = useRef<GbaRegionId>(regionId);
  regionIdRef.current = regionId;
  const [borderCrossing, setBorderCrossing] = useState<{
    fromRegion: GbaRegionId;
    toRegion: GbaRegionId;
    toName: string;
    toX: number;
    toZ: number;
    portName: string;
    directionLabel: string;
    stage: "enter_hall" | "scanning" | "cleared";
  } | null>(null);
  const borderCrossingRef = useRef(borderCrossing);
  borderCrossingRef.current = borderCrossing;
  const borderCrossingTimerRef = useRef<number | null>(null);
  const persistRef = useRef<(forceCloudSync?: boolean) => void>(() => {});
  useEffect(() => {
    try {
      window.localStorage.setItem("world2-live-sync-v1", liveSyncEnabled ? "true" : "false");
    } catch {
      // Ignore storage errors
    }
    if (!liveSyncEnabled) return;
    let cancelled = false;
    const syncClock = () => {
      setHourSilentRef.current(getBeijingHourNow());
    };
    const syncWeather = async () => {
      const w = await fetchGbaLiveWeather(regionId);
      if (cancelled || !w || !liveSyncRef.current) return;
      setLiveWeather(w);
      setRainDirectRef.current(w.isRaining, true);
    };
    syncClock();
    void syncWeather();
    const clockTimer = window.setInterval(syncClock, 30_000);
    const weatherTimer = window.setInterval(() => { void syncWeather(); }, 10 * 60 * 1000);
    return () => {
      cancelled = true;
      window.clearInterval(clockTimer);
      window.clearInterval(weatherTimer);
    };
  }, [liveSyncEnabled, regionId]);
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
      const known = new Set<string>(registry[regionId].cells);
      for (const reg of Object.values(registry)) {
        for (const c of reg.cells) known.add(c);
      }
      const distToDest = Math.hypot(waypoint.x - from.x, waypoint.z - from.z);
      // For very long routes (>8 km), plan a clean first-leg target 4.5 km toward the destination
      // so the road router always finds a connected path instead of failing cell limits.
      const routeTo = distToDest > 8000
        ? {
            x: from.x + ((waypoint.x - from.x) / distToDest) * 4500,
            z: from.z + ((waypoint.z - from.z) / distToDest) * 4500,
          }
        : waypoint;
      const [rLeft, rRight] = [Math.min(from.x, routeTo.x), Math.max(from.x, routeTo.x)];
      const [rTop, rBottom] = [Math.min(from.z, routeTo.z), Math.max(from.z, routeTo.z)];
      const keys = mapCellKeys([rLeft - 1400, rTop - 1400, rRight + 1400, rBottom + 1400], known, 160);
      const buildFallbackRoadPath = (): MapPoint[] => {
        const heading = gameRef.current?.vehicle?.body?.heading?.() ?? 0;
        const chain = planLocalRoadChain(
          from,
          heading,
          routeTo,
          liveRoadsRef.current,
          isWaterRef.current ?? undefined,
        );
        if (chain.length >= 2) {
          // NEVER append a raw multi-km straight-line jump through buildings!
          // Keep only the connected real asphalt road chain so FSD stays 100% on roads.
          const pts: MapPoint[] = chain.map((p) => [p.x, p.z]);
          const last = pts[pts.length - 1]!;
          if (Math.hypot(routeTo.x - last[0], routeTo.z - last[1]) <= 65) {
            pts.push([routeTo.x, routeTo.z]);
          }
          return pts;
        }
        return [];
      };
      if (!keys?.length) {
        // Fallback connected local road chain so BOTH minimap & L4 Autopilot stay on real asphalt roads
        setGuide({ path: buildFallbackRoadPath(), status: "已启用路网分段领航" });
        return;
      }
      routeWorker = new Worker(new URL("./gameplay/explorationRoute.worker.ts", import.meta.url), { type: "module" });
      routeWorker.onmessage = ({ data }: MessageEvent<{ path?: MapPoint[]; etaSec?: number; error?: string }>) => {
        routeWorker?.terminate();
        if (!active) return;
        const path = data.path ?? [];
        if (path.length > 1) {
          const last = path[path.length - 1]!;
          const tailStraight = Math.hypot(waypoint.x - last[0], waypoint.z - last[1]);
          const extraEtaSec = tailStraight > 120 ? Math.round((tailStraight * 1.22) / (guideMode === "walk" ? 1.45 : 13.5)) : 0;
          setGuide({ path, etaSec: (data.etaSec ?? 0) + extraEtaSec, status: data.error ? "部分路网暂不可用" : "" });
        } else {
          // Graceful fallback: snap onto connected local OSM road chain instead of cutting straight across blocks
          setGuide({ path: buildFallbackRoadPath(), status: "已切换路网链式领航" });
        }
      };
      routeWorker.onerror = () => {
        routeWorker?.terminate();
        if (active) setGuide({ path: buildFallbackRoadPath(), status: "已切换路网链式领航" });
      };
      const congestion = trafficCongestionRef.current?.() ?? [];
      routeWorker.postMessage({
        baseUrl: new URL(import.meta.env.BASE_URL, document.baseURI).href,
        keys,
        from,
        to: routeTo,
        mode: guideMode,
        strategy: routeStrategy,
        congestion,
      });
    }).catch(() => { if (active) setGuide({ path: [], status: "路线暂无法加载" }); });
    return () => { active = false; routeWorker?.terminate(); };
  }, [guideMode, guideVersion, regionId, routeStrategy, waypoint]);

  const lastAutoReplanAtRef = useRef(0);
  useEffect(() => {
    if (guide.path.length < 2) return;
    const update = () => {
      const progress = routeProgress(guide.path, livePose);
      // For multi-leg long routes (>8km where worker planned the first 4.5km leg),
      // include the true remaining distance from leg end to the real final waypoint!
      const lastPt = guide.path[guide.path.length - 1]!;
      const tailStraight = waypoint ? Math.hypot(waypoint.x - lastPt[0], waypoint.z - lastPt[1]) : 0;
      const totalRemaining = progress.remaining + (tailStraight > 120 ? tailStraight * 1.22 : 0);
      setRemaining(progress.offset > ROUTE_ACCESS_METERS + 2 ? "已偏离路线" : totalRemaining < 16 && progress.offset < 16 ? "已到路线终点"
        : progress.offset > 35 ? `距路线 ${Math.round(progress.offset)} 米`
        : `剩余 ${totalRemaining < 1000 ? `${Math.round(totalRemaining)} 米` : `${(totalRemaining / 1000).toFixed(1)} 公里`}`);
      // Seamless multi-leg handover: when within 650m of the current leg's tail (or >220m off-route)
      // and the real destination is still >180m further, automatically plan the next GPS leg!
      const nowMs = Date.now();
      if (waypoint && nowMs - lastAutoReplanAtRef.current > 4000 &&
          ((tailStraight > 180 && progress.remaining < 650) || progress.offset > 220)) {
        lastAutoReplanAtRef.current = nowMs;
        setGuideVersion((v) => v + 1);
      }
      // Track active Carpool (顺风车) passenger trip progress & automatic drop-off fare payout!
      const activePool = carpoolRideRef.current;
      if (activePool) {
        const stepM = Math.hypot(livePose.x - activePool.lastX, livePose.z - activePool.lastZ);
        const nextDriven = activePool.drivenM + (stepM < 180 ? stepM : 0);
        if (nextDriven >= activePool.targetDistM || (totalRemaining < 25 && nextDriven >= 180)) {
          const game = gameRef.current;
          if (game) {
            game.ledger.credit(activePool.fare);
            syncNeeds(`🎉 顺风车乘客「${activePool.passengerName}」已安全下车 · 实收车费 ¥${activePool.fare}`);
          }
          setCarpoolRide(null);
        } else if (stepM >= 8) {
          setCarpoolRide({ ...activePool, drivenM: nextDriven, lastX: livePose.x, lastZ: livePose.z });
        }
      }
    };
    update();
    const interval = window.setInterval(update, 520);
    return () => window.clearInterval(interval);
  }, [guide, waypoint]);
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
        const msg = error instanceof Error ? error.message : "";
        // In local standalone preview without backend `/actions`, keep offline tasks/life panels clean.
        const offline404 = /\(404\)|Failed to fetch|NetworkError/i.test(msg);
        if (alive) setLegacyPanelError(offline404 ? null : (msg || "社区数据暂时不可用"));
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
      // Derive the active region & city from the live player coordinates (not the stale
      // useEffect closure!) so teleporting or driving to HK/GZ/MO persists across F5 reload.
      const nearestDest = position && Number.isFinite(position.x) && Number.isFinite(position.z)
        ? nearestDestinationForPos(position.x, position.z)
        : INTERCITY_DESTINATIONS.find((dest) => dest.id === regionIdRef.current) ?? INTERCITY_DESTINATIONS[0]!;
      const activeRegion: GbaRegionId = nearestDest.id;
      const activeCity: WorldCityId = nearestDest.saveCity;
      const latest = loadWorld2Save();
      const homeState = { rented: current.home.rented, furniture: [...current.home.owned] };
      const shopState = { till: current.shop.till, sales: current.shop.sales };
      const jobState = { progressHours: current.job.progressHours, completedShifts: current.job.completedShifts };
      const npcMemory = current.npcs?.memories() ?? latest.npcMemoriesByRegion?.[activeRegion] ?? latest.npcMemories ?? {};
      const activeYaw = activeScene?.getYaw?.();
      saveWorld2Save({
        city: activeCity,
        region: activeRegion,
        money: current.ledger.money,
        jobProgressHours: current.job.progressHours,
        completedJobShifts: current.job.completedShifts,
        jobsByRegion: { ...latest.jobsByRegion, [activeRegion]: jobState },
        ...current.needs.snapshot(),
        referrals: latest.referrals ?? [],
        dailyMissions: latest.dailyMissions,
        shopTill: activeRegion === "sz" ? current.shop.till : latest.shopTill,
        shopSales: activeRegion === "sz" ? current.shop.sales : latest.shopSales,
        petBonds: current.pets?.bonds() ?? initialSave.petBonds ?? {},
        npcMemories: npcMemory,
        npcMemoriesByRegion: { ...latest.npcMemoriesByRegion, [activeRegion]: npcMemory },
        homeRented: activeRegion === "sz" ? current.home.rented : latest.homeRented,
        furniture: activeRegion === "sz" ? [...current.home.owned] : latest.furniture,
        homesByCity: activeRegion === activeCity ? { ...latest.homesByCity, [activeCity]: homeState } : latest.homesByCity,
        shopsByCity: activeRegion === activeCity ? { ...latest.shopsByCity, [activeCity]: shopState } : latest.shopsByCity,
        homesByRegion: { ...latest.homesByRegion, [activeRegion]: homeState },
        shopsByRegion: { ...latest.shopsByRegion, [activeRegion]: shopState },
        ...(position ? { x: position.x, z: position.z } : {}),
        ...(Number.isFinite(activeYaw) ? { yaw: activeYaw } : {}),
        ...(activeScene ? { timeOfDay: activeScene.getTimeOfDay() } : {}),
        gameDay: gameDayRef.current,
      });
      syncWorld2Money(forceCloudSync);
      syncWorld2Cloud(forceCloudSync);
    };
    persistRef.current = persist;
    const saveTimer = window.setInterval(persist, 5000);
    const onPageHide = () => persist(true);
    window.addEventListener("pagehide", onPageHide);

    let city: SliceCity = createEmptySliceCity();
    let renderCity: SliceCity = city;
    // O(1) 64m spatial hash grid for building footprints, streetLines, and fixtures —
    // cuts per-frame vehicle/FSD rayClearDist + cityLaw isBlocked from ~35ms to <0.4ms!
    const SPATIAL_CELL = 64;
    type IndexedBldg = { fp: [number, number][]; minX: number; maxX: number; minZ: number; maxZ: number };
    type IndexedSeg = { ax: number; az: number; bx: number; bz: number };
    type IndexedFix = { x: number; z: number; radius: number; kind: "pedestrian" | "sign" | "pole" | "building" };
    let spatialIndexCity: SliceCity | null = null;
    let punchedBuildingIds: ReadonlySet<string> = new Set();
    const hasActiveBuildingCollision = (building: SliceBuilding) =>
      !punchedBuildingIds.has(building.id) && hasStreetBuildingCollision(building);
    let spatialBuildings = new Map<string, IndexedBldg[]>();
    let spatialLines = new Map<string, IndexedSeg[]>();
    let spatialFixtures = new Map<string, IndexedFix[]>();
    const getSpatialIndex = () => {
      if (spatialIndexCity === renderCity) {
        return { buildings: spatialBuildings, lines: spatialLines, fixtures: spatialFixtures };
      }
      spatialIndexCity = renderCity;
      const bMap = new Map<string, IndexedBldg[]>();
      for (let i = 0; i < renderCity.buildings.length; i++) {
        const b = renderCity.buildings[i]!;
        if (!hasActiveBuildingCollision(b)) continue;
        const fp = b.footprint;
        if (!fp || fp.length < 3) continue;
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (let k = 0; k < fp.length; k++) {
          const px = fp[k]![0], pz = fp[k]![1];
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (pz < minZ) minZ = pz;
          if (pz > maxZ) maxZ = pz;
        }
        const entry: IndexedBldg = { fp, minX, maxX, minZ, maxZ };
        const gx0 = Math.floor(minX / SPATIAL_CELL), gx1 = Math.floor(maxX / SPATIAL_CELL);
        const gz0 = Math.floor(minZ / SPATIAL_CELL), gz1 = Math.floor(maxZ / SPATIAL_CELL);
        for (let gx = gx0; gx <= gx1; gx++) {
          for (let gz = gz0; gz <= gz1; gz++) {
            const key = `${gx},${gz}`;
            let list = bMap.get(key);
            if (!list) { list = []; bMap.set(key, list); }
            list.push(entry);
          }
        }
      }
      const lMap = new Map<string, IndexedSeg[]>();
      for (const line of renderCity.streetLines ?? []) {
        const first = line.points[0];
        if (line.kind === "hedge" || (first && isInsideWowReplicaPark(first[0], first[1]))) continue;
        const polylines = line.runs ?? [line.points];
        for (const pts of polylines) {
          for (let i = 1; i < pts.length; i++) {
            const ax = pts[i - 1]![0], az = pts[i - 1]![1];
            const bx = pts[i]![0], bz = pts[i]![1];
            const seg: IndexedSeg = { ax, az, bx, bz };
            const gx0 = Math.floor(Math.min(ax, bx) / SPATIAL_CELL), gx1 = Math.floor(Math.max(ax, bx) / SPATIAL_CELL);
            const gz0 = Math.floor(Math.min(az, bz) / SPATIAL_CELL), gz1 = Math.floor(Math.max(az, bz) / SPATIAL_CELL);
            for (let gx = gx0; gx <= gx1; gx++) {
              for (let gz = gz0; gz <= gz1; gz++) {
                const key = `${gx},${gz}`;
                let list = lMap.get(key);
                if (!list) { list = []; lMap.set(key, list); }
                list.push(seg);
              }
            }
          }
        }
      }
      const fMap = new Map<string, IndexedFix[]>();
      for (const f of renderCity.fixtures ?? []) {
        if (f.kind !== "traffic_signals" && f.kind !== "street_lamp" && f.kind !== "barrier" && f.kind !== "bus_stop" && f.kind !== "kiosk" && f.kind !== "tree") continue;
        const fx = f.position[0], fz = f.position[1];
        const key = `${Math.floor(fx / SPATIAL_CELL)},${Math.floor(fz / SPATIAL_CELL)}`;
        let list = fMap.get(key);
        if (!list) { list = []; fMap.set(key, list); }
        list.push({
          x: fx,
          z: fz,
          radius: f.kind === "bus_stop" || f.kind === "kiosk" ? 1.55 : f.kind === "barrier" ? 1.1 : 0.65,
          kind: f.kind === "bus_stop" || f.kind === "kiosk" ? "building" : f.kind === "barrier" ? "sign" : "pole",
        });
      }
      spatialBuildings = bMap;
      spatialLines = lMap;
      spatialFixtures = fMap;
      return { buildings: bMap, lines: lMap, fixtures: fMap };
    };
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
    let remoteCrowd: RemoteCrowdManager | null = null;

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
    const exitToStreet = (interiors: Interiors): boolean => {
      const position = interiors.streetExit();
      const door = interiors.current;
      if (!position || !door) return false;
      const out = findOutdoorExit?.(position, door) ??
        { ...position, y: w2scene?.groundHeightAt(position.x, position.z) ?? 0 };
      interiors.exit();
      saveLastSpawnMode("outdoor");
      w2scene?.setYaw(outdoorCameraYaw ?? 0, true);
      respawnPlayer(out.x, out.z, out.y);
      return true;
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
        } else setHud((h) => ({ ...h, toast: "车旁空间不足，停到开阔处再下车" }));
        return;
      }
      if (game.interiors.inside) {
        if (game.interiors.nearExit(playerPos)) {
          if (!exitToStreet(game.interiors)) {
            setHud((h) => ({ ...h, toast: "门外暂时被挡住了，稍等再出门" }));
            return;
          }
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
          if (game.interiors.current.layout === "restaurant") {
            if (!game.ledger.debit(68)) {
              setHud((h) => ({ ...h, toast: "点一席广式烧鹅虾饺早茶需 ¥68，余额不足" }));
              return;
            }
            game.needs.enjoy(45, 26);
            setDailyMissions(markDailyMission("meal"));
            setHud((h) => ({ ...h, money: game.ledger.money, hunger: game.needs.hunger, mood: game.needs.mood, toast: "🍲 在广式茶楼享用了虾饺皇与脆皮烧鹅 · 饱腹 +45 · 心情 +26" }));
            return;
          }
          if (game.interiors.current.layout === "teahouse") {
            if (!game.ledger.debit(48)) {
              setHud((h) => ({ ...h, toast: "品茗凤凰单丛工夫茶需 ¥48，余额不足" }));
              return;
            }
            game.needs.enjoy(18, 30);
            setDailyMissions(markDailyMission("meal"));
            setHud((h) => ({ ...h, money: game.ledger.money, hunger: game.needs.hunger, mood: game.needs.mood, toast: "🍵 在岭南非遗茶室冲泡凤凰单丛与手作绿豆饼 · 心情 +30" }));
            return;
          }
          setShopOpen(true);
          return;
        }
        if (game.interiors.current?.layout) {
          const lay = game.interiors.current.layout;
          const vName = game.interiors.current.name;
          if (lay === "hotel") {
            if (!game.ledger.debit(188)) {
              setHud((h) => ({ ...h, toast: "入住五星酒店行政套房需 ¥188，余额不足" }));
              return;
            }
            game.needs.rest();
            game.needs.rest();
            game.needs.enjoy(20, 32);
            setHud((h) => ({ ...h, money: game.ledger.money, energy: game.needs.energy, hunger: game.needs.hunger, mood: game.needs.mood, toast: `🏨 在${vName}行政酒廊与套房深度休整 · 精力全满 · 心情 +32` }));
            return;
          }
          if (lay === "cinema") {
            if (!game.ledger.debit(55)) {
              setHud((h) => ({ ...h, toast: "IMAX 巨幕电影票 ¥55，余额不足" }));
              return;
            }
            game.needs.enjoy(8, 34);
            setHud((h) => ({ ...h, money: game.ledger.money, mood: game.needs.mood, toast: `🎬 在${vName}观看了港风警匪巨幕大片 · 心情 +34` }));
            return;
          }
          if (lay === "clinic") {
            game.needs.rest();
            game.needs.rest();
            game.ledger.credit(160);
            setHud((h) => ({ ...h, money: game.ledger.money, energy: game.needs.energy, mood: game.needs.mood, toast: `🩺 在${vName}完成全科理疗并协助急诊分诊 · 精力恢复 · 补贴 +¥160` }));
            return;
          }
          if (lay === "classroom") {
            game.needs.enjoy(0, 18);
            game.ledger.credit(90);
            setHud((h) => ({ ...h, money: game.ledger.money, mood: game.needs.mood, toast: `🎓 在${vName}完成大湾区数字科技公开课研习 · 奖学金 +¥90 · 心情 +18` }));
            return;
          }
          if (lay === "baoanAirportT3") {
            game.interiors.exit();
            const runwayOrigin = { x: -14318, z: -8567 };
            const res = game.aviationAndSports?.start("airplane", runwayOrigin);
            if (res) {
              setAvSnap(game.aviationAndSports!.snapshot());
              sfx("chime");
              setHud((h) => ({ ...h, toast: `✈️ 已在宝安机场 T3 过安检登机！双发客机已从跑道起飞冲上云霄！` }));
            }
            return;
          }
          if (lay === "szNorthHsr") {
            game.interiors.exit();
            const dests = [
              { id: "gz" as const, name: "广州南 · 广州塔商圈", enu: getScenicSpotEnu("gz_canton_tower") },
              { id: "hk" as const, name: "香港西九龙 · 故宫艺术区", enu: getScenicSpotEnu("hk_west_kowloon") },
              { id: "zh" as const, name: "珠海站 · 日月贝海滨", enu: getScenicSpotEnu("zh_riyuebei") },
            ];
            const pick = dests[Math.floor(Math.random() * dests.length)]!;
            if (pick.enu) {
              setRegionId(pick.id);
              game.teleportTo?.(pick.enu.x, pick.enu.z + 25);
            }
            game.needs.enjoy(0, 14);
            sfx("chime");
            setHud((h) => ({ ...h, mood: game.needs.mood, toast: `🚄 滴！深圳北站刷证过闸乘坐复兴号高铁，极速抵达【${pick.name}】！` }));
            return;
          }
          if (lay === "metroHubHall" || lay === "busTerminal") {
            game.interiors.exit();
            game.needs.enjoy(0, 10);
            sfx("chime");
            setHud((h) => ({
              ...h,
              mood: game.needs.mood,
              toast: lay === "metroHubHall" ? "🚇 滴！深圳地铁枢纽扫码过闸，已快速抵达换乘街区！" : "🚌 滴！湾区跨城快巴检票上车，一路畅行！",
            }));
            return;
          }
          if (lay === "library") {
            game.needs.enjoy(0, 22);
            setHud((h) => ({ ...h, mood: game.needs.mood, toast: `📚 在${vName}沉浸阅读岭南历史典籍 · 心情 +22` }));
            return;
          }
          if (lay === "mall") {
            if (!game.ledger.debit(88)) {
              setHud((h) => ({ ...h, toast: "商场潮牌消费需 ¥88，余额不足" }));
              return;
            }
            game.needs.enjoy(18, 28);
            setHud((h) => ({ ...h, money: game.ledger.money, hunger: game.needs.hunger, mood: game.needs.mood, toast: `🛍️ 在${vName}逛街购物享下午茶 · 心情 +28` }));
            return;
          }
          if (lay === "gym") {
            if (!game.ledger.debit(38)) {
              setHud((h) => ({ ...h, toast: "24H 铁馆单次健身与拳击私教课需 ¥38，余额不足" }));
              return;
            }
            game.needs.rest();
            game.needs.enjoy(-8, 32);
            setHud((h) => ({ ...h, money: game.ledger.money, energy: game.needs.energy, mood: game.needs.mood, toast: `💪 在${vName}完成卧推力量训练与有氧冲刺 · 体能充沛 · 心情 +32` }));
            return;
          }
          if (lay === "ktv") {
            if (!game.ledger.debit(98)) {
              setHud((h) => ({ ...h, toast: "霓虹 Livehouse & KTV 包厢欢唱需 ¥98，余额不足" }));
              return;
            }
            game.needs.enjoy(22, 38);
            setHud((h) => ({ ...h, money: game.ledger.money, hunger: game.needs.hunger, mood: game.needs.mood, toast: `🎤 在${vName}嗨唱粤语金曲至深夜 · 压力全消 · 心情 +38` }));
            return;
          }
          if (lay === "dojo") {
            game.ledger.credit(140);
            game.needs.enjoy(0, 28);
            const nextW = game.urbanLife?.cycleWeapon(actor?.group);
            setHud((h) => ({
              ...h,
              money: game.ledger.money,
              mood: game.needs.mood,
              toast: `🥋 在${vName}参拜武林宗师并演练木人桩！获授神兵「${nextW?.emoji ?? "⚔️"} ${nextW?.name ?? "八斩双刀"}」· 束脩 +¥140`,
            }));
            return;
          }
          if (lay === "policeStation") {
            game.ledger.credit(220);
            game.needs.enjoy(0, 24);
            game.urbanLife?.setEquippedWeapon("tactical_baton", actor?.group);
            setHud((h) => ({ ...h, money: game.ledger.money, mood: game.needs.mood, toast: `🚔 在${vName}参与 11 城联防案情研判并领用「PTU 脉冲战术警棍」· 警务补贴 +¥220` }));
            return;
          }
          if (lay === "courthouse") {
            game.ledger.credit(260);
            game.needs.enjoy(0, 22);
            setHud((h) => ({ ...h, money: game.ledger.money, mood: game.needs.mood, toast: `⚖️ 在${vName}担任大湾区跨境商事庭审陪审员 · 司法津贴 +¥260 · 心情 +22` }));
            return;
          }
          if (lay === "apartment" || lay === "villaResort" || lay === "villaGlass" || lay === "styleNordic" || lay === "styleLuxury" || lay === "styleIndustrial" || lay === "styleJapanese" || lay === "styleChinese") {
            game.needs.rest();
            game.needs.rest();
            game.needs.enjoy(35, 30);
            setHud((h) => ({ ...h, energy: game.needs.energy, hunger: game.needs.hunger, mood: game.needs.mood, toast: `🛋️ 在${vName}体验精装样板房并小憩 · 精力全满 · 心情 +30` }));
            return;
          }
          if (lay === "convenienceStore" || lay === "nightMarketDiner") {
            const cost = lay === "convenienceStore" ? 22 : 48;
            if (game.ledger.money >= cost) game.ledger.debit(cost);
            game.needs.enjoy(45, 25);
            const nextHp = Math.min(100, playerHpRef.current + 45);
            playerHpRef.current = nextHp;
            setPlayerHp(nextHp);
            const buffLabel = lay === "convenienceStore" ? "🍢 7-11 鱼蛋柠檬茶 Buff" : "🥩 潮汕牛肉火锅热血 Buff";
            streetBuffRef.current = { label: buffLabel, until: performance.now() + 90_000, dmgMult: 1.35, defMult: 0.7 };
            setHud((h) => ({
              ...h,
              money: game.ledger.money,
              hunger: game.needs.hunger,
              mood: game.needs.mood,
              toast: `${buffLabel} 生效 90 秒！生命 +45 · 攻击 +35% · 减伤 30%`,
            }));
            return;
          }
          if (lay === "borderPort") {
            const activeCross = borderCrossingRef.current;
            if (activeCross) {
              performBorderScan(activeCross);
            } else {
              const nextRegion: GbaRegionId = regionIdRef.current === "hk" ? "sz" : "hk";
              const targetDest = INTERCITY_DESTINATIONS.find((d) => d.id === nextRegion)!;
              performBorderScan({
                fromRegion: regionIdRef.current,
                toRegion: nextRegion,
                toName: targetDest.name,
                toX: targetDest.x,
                toZ: targetDest.z,
                portName: "深圳湾口岸 · 一地两检联检大厅",
                directionLabel: `${GBA_REGION_NAMES[regionIdRef.current]} → ${GBA_REGION_NAMES[nextRegion]}`,
                stage: "enter_hall",
              });
            }
            return;
          }
          if (lay === "barberFashion") {
            if (game.ledger.money >= 68) game.ledger.debit(68);
            game.needs.enjoy(0, 26);
            emergencyActionRef.current.clearWanted();
            setHud((h) => ({ ...h, money: game.ledger.money, mood: game.needs.mood, toast: `💈 在${vName}换了一身潮牌新造型！心情 +26 · 警方通缉热度已消除 🕶️` }));
            return;
          }
          if (lay === "carShowroom") {
            if (!exitToStreet(game.interiors)) return;
            game.vehicle.selectType("前海超跑 GT");
            game.resetVehicleDamage?.();
            setHud((h) => ({ ...h, toast: `🏎️ 已从 4S 展厅提车「前海超跑 GT」并停在门口，按 E 直接试驾！` }));
            return;
          }
          if (lay === "esportsLounge") {
            game.ledger.credit(180);
            game.needs.enjoy(0, 28);
            setHud((h) => ({ ...h, money: game.ledger.money, mood: game.needs.mood, toast: `🎮 在${vName}拿下湾区电竞/桌球排位赛五连胜！奖金 +¥180 · 心情 +28` }));
            return;
          }
          if (lay === "bankHall") {
            game.ledger.credit(600);
            game.needs.enjoy(0, 18);
            setHud((h) => ({ ...h, money: game.ledger.money, mood: game.needs.mood, toast: `🏦 在${vName}领取大湾区科创人才补贴 +¥600 · 本月城中村房租水电已自动结清！` }));
            return;
          }
          if (lay === "undergroundParking") {
            game.needs.rest();
            emergencyActionRef.current.clearWanted();
            setHud((h) => ({ ...h, energy: game.needs.energy, toast: `⚡ 地下 800V 超充完成 & 成功隐蔽摆脱警方视线 · 通缉解除！` }));
            return;
          }
          if (lay === "officeLobby") {
            // Elevator direct to the Rooftop Helipad!
            const door = game.interiors.current.door;
            game.interiors.exit();
            w2scene?.setYaw(outdoorCameraYaw ?? 0, true);
            const roofBuilding = renderCity.buildings.find((b: SliceBuilding) => Math.hypot(centroidOf(b.footprint).x - door.x, centroidOf(b.footprint).z - door.z) < 48);
            const roofY = Math.max(24, (roofBuilding?.height ?? 48) + 0.6);
            const roofCenter = roofBuilding ? centroidOf(roofBuilding.footprint) : { x: door.x, z: door.z };
            respawnPlayer(roofCenter.x, roofCenter.z, roofY);
            setHud((h) => ({ ...h, toast: `🚁 已乘高速观光电梯直达${vName} ${Math.round(roofY)}m 天台停机坪！可俯瞰天际线或召唤直升机` }));
            return;
          }
        }
        if (game.interiors.current?.role === "home") {
          const fixture = game.interiors.nearFixture(playerPos);
          if (fixture?.id === "window") {
            const opened = game.interiors.toggleWindow();
            if (opened !== null) {
              sfx("chime");
              if (opened) game.needs.enjoy(0, 6);
              setHud((h) => ({
                ...h,
                mood: game.needs.mood,
                toast: opened ? "🪟 已推开观景窗，海风徐徐吹入！心情 +6" : "🪟 已合上观景窗，室内回归静谧",
              }));
            }
          } else if (fixture?.id === "kitchen") {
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
      const nearestPoliceDist = game.cityLaw?.nearestPoliceUnitDistance?.(playerPos) ?? Infinity;
      const ownCarPos = game.vehicle.carGroup.position;
      const ownCarDist = game.vehicle.isStowed?.() ? Infinity : Math.hypot(ownCarPos.x - playerPos.x, ownCarPos.z - playerPos.z);
      // Explicit transit doors (metro/airport) keep top priority only when player is NOT right beside their own car.
      if (nearbyDoor?.transit && ownCarDist > 3.6) {
        enterBuilding(game, nearbyDoor);
        return;
      }
      // If a police cruiser is closer than the player's own parked car (and within 6.8m), hijack the police cruiser first!
      if (nearestPoliceDist < 6.8 && nearestPoliceDist < ownCarDist) {
        const hijacked = game.hijackNearestCar?.(playerPos);
        if (hijacked) {
          body?.setMounted?.(true);
          setHud((h) => ({ ...h, toast: `🚔 强行抢夺【${hijacked.label}】！警笛拉响 · 全城通缉升级 ★★` }));
          return;
        }
      }
      // Always prioritize boarding the player's own nearby vehicle over generic residential/shop doors (fixes Dongguan spawn KeyF hijack!)
      if (game.vehicle.tryEnter()) {
        body?.setMounted?.(true);
        return;
      }
      if (nearbyDoor?.transit || nearbyDoor?.role === "home" || nearbyDoor?.layout) {
        enterBuilding(game, nearbyDoor);
        return;
      }
      const hijacked = game.hijackNearestCar?.(playerPos);
      if (hijacked) {
        body?.setMounted?.(true);
        setHud((h) => ({ ...h, toast: `🚗 强行拦车夺取【${hijacked.label}】！行人惊慌逃散 · 警方通缉 ★` }));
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
          const nextHp = Math.min(100, playerHpRef.current + 30);
          playerHpRef.current = nextHp;
          setPlayerHp(nextHp);
          streetBuffRef.current = { label: `🍢 ${paid.stall.item} Buff`, until: performance.now() + 90_000, dmgMult: 1.35, defMult: 0.7 };
          setHud((h) => ({
            ...h,
            hunger: game.needs.hunger,
            mood: game.needs.mood,
            toast: `在${paid.stall!.name}买了${paid.stall!.item} · ¥${paid.stall!.price}（回血 +30 · 90秒攻击 +35% 减伤 30%）`,
          }));
        } else {
          setHud((h) => ({ ...h, toast: paid.error ?? "买不成" }));
        }
        return;
      }
      const near = game.npcs.nearest(playerPos, 2.5);
      if (near) {
        const greet = game.npcs.greet(near.id);
        if (greet) speakNpcLine(game.npcs, near.id, greet, near.name, regionIdRef.current);
        setTalk({
          npc: near,
          lines: greet ? [{ who: near.name, text: greet }] : [],
        });
        return;
      }
      const encounter = game.urbanLife?.nearestEncounter(playerPos, 9.5);
      if (encounter && game.urbanLife) {
        const done = game.urbanLife.completeEncounter(encounter.id);
        if (done) {
          if (done.rewardMoney > 0) game.ledger.credit(done.rewardMoney);
          game.needs.enjoy(0, done.rewardMood);
          setHud((h) => ({
            ...h,
            money: game.ledger.money,
            mood: game.needs.mood,
            toast: done.toastResult,
          }));
          return;
        }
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
    const dynamicBuildingColliders = new Map<string, { source: SliceBuilding; colliders: ReturnType<typeof addBuildingColliders> }>();
    const dynamicStreetLineColliders = new Map<string, { source: SliceStreetLine; colliders: ReturnType<typeof addStreetLineColliders> }>();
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
    let coastData: Awaited<ReturnType<typeof loadBayCoast>> = null;
    const makeCharacter = (b: PlayerBody): CharacterController => {
      if (!actor) throw new Error("[world2] makeCharacter before rig loaded");
      return createCharacterController({
        body: b,
        actor,
        getCameraYaw: () => w2scene?.getCameraYaw() ?? Math.PI,
        nudgeCameraYaw: (targetYaw, dt, rate) => w2scene?.nudgeYawToward?.(targetYaw, dt, rate),
        stick: stickRef.current,
        autoForward: () => continuousForwardRef.current,
        groundMotion: (position) => gameRef.current?.interiors?.metroGroundMotion(position) ?? 0,
        onStopAutoForward: () => changeContinuousForward(false),
        playFootstep: playPlayerFootstep,
        onInteract: doInteract,
        onStanceChange: (st) => setPlayerStance(st),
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
      if (gameRef.current?.vehicle?.driving) {
        gameRef.current.vehicle.setAutopilot(false);
        gameRef.current.vehicle.exit();
      }
      if (gameRef.current?.interiors?.exit()) w2scene?.setYaw(outdoorCameraYaw ?? 0, true);
      // If teleporting directly to a huge 3D landmark center, offset ~52m to an open viewing spot
      // so the player never lands inside the landmark base or an overlapping podium roof.
      let tx = x;
      let tz = z;
      let faceLandmark: { x: number; z: number } | null = null;
      for (const site of GBA_LANDMARK_SITES) {
        if (Math.hypot(site.x - x, site.z - z) < Math.max(18, site.radius * 0.85)) {
          const offset = Math.max(44, Math.min(72, site.radius + 22));
          tx = site.x;
          tz = site.z + offset;
          faceLandmark = { x: site.x, z: site.z };
          break;
        }
      }
      const land = nearestCoastalLand(coastData, tx, tz) ?? nearestCoastalLand(coastData, x, z) ?? { x: tx, z: tz };
      if (land) {
        if (gameRef.current?.teleportTo) {
          gameRef.current.teleportTo(land.x, land.z);
        } else {
          respawnPlayer(land.x, land.z);
        }
        if (faceLandmark) {
          const viewYaw = Math.atan2(faceLandmark.x - land.x, faceLandmark.z - land.z);
          w2scene?.setYaw(viewYaw, true);
        }
        // Keep regionId, clean hash, and localStorage immediately synchronized on teleport
        // so refreshing right after jumping to another city stays at the new spot.
        const dest = nearestDestinationForPos(land.x, land.z);
        if (regionIdRef.current !== dest.id) {
          regionIdRef.current = dest.id;
          setRegionId(dest.id);
        }
        if (window.location.hash.includes("city=") || window.location.hash.includes("region=")) {
          try { window.history.replaceState(null, "", "#world2"); } catch { /* ignore */ }
        }
        persistRef.current(false);
      }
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
    let gbaBuildingKit: GbaBuildingKitController | null = null;
    let gbaProBlocks: ReturnType<typeof createGbaProBlocksLayer> | null = null;
    const isAncestralBuilding = (b: SliceCity["buildings"][number]) => {
      const n = b.name ?? "";
      return n.includes("祠") || n.includes("大夫第") || n.includes("宗祠");
    };
    const excludeKitBuilding = (b: SliceCity["buildings"][number]) =>
      isBespokeLandmarkOccupied(b) ||
      (!b.enterable && !isAncestralBuilding(b) && ((buildingDisplayRef.current.proBlocks && !isHuaqiaoStreetBuilding(b)) || classifyBuildingForKit(b) !== null));
    const createStreamer = (focus: { x: number; z: number }): ChunkStreamer => {
      if (!w2scene) throw new Error("[world2] createStreamer before scene");
      const s = createChunkStreamer(
        w2scene.scene,
        renderCity,
        (key, content, buildCity) => {
          const rect = chunkRectOf(key);
          const chunk = new THREE.Group();
          chunk.add(buildBuildings({ ...buildCity, buildings: content.buildings.map(({ building }) => building) }, materials, { clipRect: rect, propRect: rect, excludeBuilding: excludeKitBuilding }));
          chunk.add(buildRoads(cityRoadsForChunk(buildCity, key), { clipRect: rect }));
          return chunk;
        },
        {
          buildChunkSteps: (key, content, buildCity) => {
            const rect = chunkRectOf(key);
            const roadCity = cityRoadsForChunk(buildCity, key);
            // Pre-filter excluded buildings BEFORE batching so Pro-Block cities (HK/Macau/SZ)
            // never spawn redundant empty/tiny buildBuildings() groups and extra draw calls!
            const keptBuildings = content.buildings
              .map(({ building }) => building)
              .filter((b) => !excludeKitBuilding(b));
            const steps: Array<() => THREE.Group> = [
              () => buildRoads(roadCity, { clipRect: rect }),
            ];
            if (keptBuildings.length === 0) return steps;
            const BATCH = 12;
            const buildSlice = (slice: SliceCity["buildings"]) => {
              const grp = buildBuildings({ ...buildCity, buildings: slice }, materials, { clipRect: rect, propRect: rect });
              // Match Shenzhen Pro-Blocks shadow budget across all 11 cities (hero & player car keep crisp shadows)
              if (buildingDisplayRef.current.proBlocks) {
                grp.traverse((node) => { node.castShadow = false; });
              }
              return grp;
            };
            if (keptBuildings.length <= BATCH) {
              steps.push(() => buildSlice(keptBuildings));
            } else {
              for (let i = 0; i < keptBuildings.length; i += BATCH) {
                const slice = keptBuildings.slice(i, i + BATCH);
                steps.push(() => buildSlice(slice));
              }
            }
            return steps;
          },
          buildSimpleChunk: (key, buildCity) => buildRoads(cityRoadsForChunk(buildCity, key), { clipRect: chunkRectOf(key), detail: "simple" }),
          buildSimpleBuildings: (key, content, buildCity) => {
            const group = buildBuildings({ ...buildCity, buildings: content.buildings.map(({ building }) => building) },
              materials, { clipRect: chunkRectOf(key), detail: "overview", excludeBuilding: excludeKitBuilding });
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
      // Pipeline Rapier WASM physics + all character GLBs in parallel with API join & city JSON
      // instead of blocking sequentially — cuts cold startup time by ~2-3x!
      const physicsPreloadPromise = createPhysicsWorld();
      const rigPreloadPromise = Promise.all([
        loadCharacterRig(PLAYER_HERO_VARIANT),
        loadCharacterRig("athletic_man"),
        loadCharacterRig("npc_boss"),
        PLAYER_HERO_VARIANT === "remy" ? Promise.resolve(null) : loadCharacterRig("remy"),
      ]);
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
      liveRoadsRef.current = city.roads;
      isWaterRef.current = (x, z) => Boolean(coastData && isCoastalWater(coastData, x, z));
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
      const regionDest = INTERCITY_DESTINATIONS.find((item) => item.id === regionId);
      const savedMatchesRegion =
        Number.isFinite(initialSave.x) &&
        Number.isFinite(initialSave.z) &&
        (!regionDest || Math.hypot(initialSave.x! - regionDest.x, initialSave.z! - regionDest.z) < 75_000);
      if (savedMatchesRegion) {
        anchors.playerSpawn.x = initialSave.x!;
        anchors.playerSpawn.z = initialSave.z!;
      } else if (regionDest) {
        anchors.playerSpawn.x = regionDest.x;
        anchors.playerSpawn.z = regionDest.z;
        anchors.carSpawn = { x: regionDest.x, z: regionDest.z, heading: 0 };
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
      // Always load the 11-city GBA coastline (covers [-188km..139km, -90km..84km] including Shenzhen)
      // so driving/flying/switching across all 11 cities never falls back to coarse 64m SRTM water squares.
      const shore = loadBayCoast();
      const [regionWorldModule, regionWorldIndex, shenzhenCityModule, shenzhenDetail, fullCityIndex, metroAccess, mappedCoast, hubs, storefronts] = await Promise.all([
        import("./render/regionWorld"),
        loadRegionWorldIndex(),
        regionId === "sz" ? import("./render/shenzhenCity") : Promise.resolve(null),
        regionId === "sz" ? loadShenzhenCityDetail() : Promise.resolve(null),
        fullCityTileIndex ? Promise.resolve(fullCityTileIndex) : loadFullCityTileIndex().catch((error: unknown) => { console.warn("[world2] 全域细节区块索引暂不可用", error); return null; }),
        regionId === "sz" ? loadShenzhenMetroAccess() : loadRegionalRail(regionId),
        shore,
        shore.then((data) => loadRegionalHubs(regionId, data)),
        loadStorefrontPilot(),
      ]);
      if (cancelled) {
        if (storefronts) new Set(storefronts.values()).forEach((geometry) => geometry.dispose());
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
        if (storefronts) new Set(storefronts.values()).forEach((geometry) => geometry.dispose());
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
      const w = await physicsPreloadPromise;
      if (cancelled) {
        disposeBuildingMaterials(materials);
        w.dispose();
        return;
      }
      physicsWorld = w;
      const groundTiles = createGroundTileGrid(w);
      groundTiles.update(anchors.playerSpawn, anchors.carSpawn);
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
      scene2.setQualityPreset?.(graphicsQualityRef.current);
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
      city = renderCity = clearGroundRoadGuardRails(baseMetroCity.city);
      liveRoadsRef.current = baseMetroCity.city.roads;
      metroEntrances.setCity(city, baseMetroCity.sites);
      const baseAreaIds = new Set((city.greenAreas ?? []).map((area) => area.id));
      const baseWaterwayIds = new Set((city.waterways ?? []).map((waterway) => waterway.id));
      const baseFixtureIds = new Set((city.fixtures ?? []).map((fixture) => fixture.id));
      // Landmark collision follows each landmark's real rendered mesh (trimesh), so scenic gates,
      // paifang, arcades, temple courtyards, plazas and open frames (Ferris wheels, Eiffel) are
      // walkable. The old coarse span×0.38 box turned ~60 scenic spots into 24–68 m invisible walls.
      // Bound once createGbaLandmarks() runs further below (boot may refresh colliders earlier).
      let landmarkMeshSource: GbaLandmarksLayer | null = null;
      const landmarkColliders = new Map<string, ReturnType<typeof addBuildingColliders>>();
      const pendingLandmarkColliders = new Set<string>();
      let landmarkColliderDisplay = buildingDisplayRef.current;
      const refreshLandmarkColliders = (focus: { x: number; z: number }) => {
        pendingLandmarkColliders.clear();
        const disp = buildingDisplayRef.current;
        landmarkColliderDisplay = disp;
        for (let i = 0; i < GBA_LANDMARK_SITES.length; i++) {
          const s = GBA_LANDMARK_SITES[i]!;
          const regionEnabled = !disp.enabledRegions || disp.enabledRegions.has(s.region);
          const inRange = disp.landmarks && regionEnabled &&
            Math.abs(s.x - focus.x) <= DYNAMIC_BUILDING_COLLISION_RADIUS_M &&
            Math.abs(s.z - focus.z) <= DYNAMIC_BUILDING_COLLISION_RADIUS_M;
          if (!inRange) {
            const old = landmarkColliders.get(s.id);
            if (old) {
              for (const c of old) w.world.removeCollider(c, true);
              landmarkColliders.delete(s.id);
            }
            continue;
          }
          if (landmarkColliders.has(s.id) || (s.height ?? 10) < 2.2) continue;
          const baseY = scene2.groundHeightAt(s.x, s.z);
          if (s.id === "gba-sz-baywheel") {
            // Near the playable wheel the landmark mesh is hidden in favour of scenicAttractions'
            // own wheel, whose ticket hall/queue/turnstile sit under the rim. Collide only with
            // its 4 A-frame leg feet (legs at x=±7.4, z=±3.35, tilted 0.31 rad → feet at x≈±11.4).
            const legs: ReturnType<typeof addBuildingColliders> = [];
            for (const sx of [-1, 1]) for (const sz of [-3.35, 3.35]) {
              legs.push(w.world.createCollider(
                w.rapier.ColliderDesc.cylinder(2.5, 0.85).setTranslation(s.x + sx * 11.4, baseY + 2.5, s.z + sz),
              ));
            }
            landmarkColliders.set(s.id, legs);
            continue;
          }
          const mesh = landmarkMeshSource?.collisionMesh(s.id);
          if (mesh === undefined) {
            pendingLandmarkColliders.add(s.id);
            continue;
          }
          if (mesh) {
            try {
              const collider = w.world.createCollider(
                w.rapier.ColliderDesc.trimesh(mesh.positions, mesh.indices).setFriction(0.7),
              );
              w.markBuildingCollider(collider);
              landmarkColliders.set(s.id, [collider]);
              continue;
            } catch (error) {
              console.warn(`[world2] landmark trimesh collider failed (${s.id})`, error);
            }
          }
          // A footprint box would seal courtyards and walk-through entrances.
          landmarkColliders.set(s.id, []);
        }
      };
      const pendingDynamicBuildings: SliceBuilding[] = [];
      const drainPendingDynamicColliders = (budget = 8) => {
        let added = 0;
        while (pendingDynamicBuildings.length > 0 && added < budget) {
          const b = pendingDynamicBuildings.pop()!;
          if (dynamicBuildingColliders.has(b.id)) continue;
          dynamicBuildingColliders.set(b.id, { source: b, colliders: addBuildingColliders(w, [b]) });
          added++;
        }
      };
      let collisionPunchRevision: number | undefined;
      let collisionProDisplay = buildingDisplayRef.current;
      const refreshFullDetailColliders = (focus: { x: number; z: number }) => {
        collisionPunchRevision = gbaProBlocks?.punchRevision;
        collisionProDisplay = buildingDisplayRef.current;
        const boxes = gbaProBlocks?.punchedGroundBoxesNear?.(focus.x, focus.z, DYNAMIC_BUILDING_COLLISION_RADIUS_M) ?? [];
        const kitBodiesVisible = collisionProDisplay.kitBuildings && !gbaProBlocks?.hasActiveBlockNear(focus.x, focus.z);
        const nextPunchedIds = new Set<string>();
        const nearby = new Map<string, SliceBuilding>();
        const nearbyStreetLines = new Map<string, SliceStreetLine>();
        for (const building of renderCity.buildings) {
          if (footprintBoundsDistance(building.footprint, focus.x, focus.z) <= DYNAMIC_BUILDING_COLLISION_RADIUS_M) {
            if (!isHuaqiaoStreetBuilding(building) && excludeKitBuilding(building) && hasStreetBuildingCollision(building)) {
              const bounds = footprintBoundsCache.get(building.footprint)!;
              const centerX = (bounds.minX + bounds.maxX) / 2;
              const centerZ = (bounds.minZ + bounds.maxZ) / 2;
              const hasKitBody = kitBodiesVisible && classifyBuildingForKit(building) !== null;
              const hasProBlock = collisionProDisplay.proBlocks &&
                gbaProBlocks?.hasActiveBlockNear(centerX, centerZ);
              // Match both footprint extents to avoid removing an adjacent building
              // or a smaller building inside the bounds of a concave component.
              const punched = boxes.some((box) =>
                Math.abs(box.minX - bounds.minX) <= 0.75 && Math.abs(box.maxX - bounds.maxX) <= 0.75 &&
                Math.abs(box.minZ - bounds.minZ) <= 0.75 && Math.abs(box.maxZ - bounds.maxZ) <= 0.75);
              if (!hasKitBody && (!hasProBlock || punched)) {
                nextPunchedIds.add(building.id);
                continue;
              }
            }
            nearby.set(building.id, building);
          }
        }
        if (nextPunchedIds.size !== punchedBuildingIds.size || [...nextPunchedIds].some((id) => !punchedBuildingIds.has(id))) {
          punchedBuildingIds = nextPunchedIds;
          spatialIndexCity = null;
        }
        for (const line of renderCity.streetLines ?? []) {
          if (line.kind === "hedge") continue;
          const first = line.points[0];
          if (first && isInsideWowReplicaPark(first[0], first[1])) continue;
          if (streetLineBoundsDistance(line, focus.x, focus.z) <= DYNAMIC_BUILDING_COLLISION_RADIUS_M) nearbyStreetLines.set(line.id, line);
        }
        // Keep colliders for buildings/lines that remain in range. Rebuilding
        // every visible trimesh on a 100 m step caused periodic frame spikes.
        for (const [id, { source, colliders }] of dynamicBuildingColliders) {
          if (nearby.get(id) === source) continue;
          for (const collider of colliders) w.world.removeCollider(collider, true);
          dynamicBuildingColliders.delete(id);
        }
        for (const [id, { source, colliders }] of dynamicStreetLineColliders) {
          if (nearbyStreetLines.get(id) === source) continue;
          for (const collider of colliders) w.world.removeCollider(collider, true);
          dynamicStreetLineColliders.delete(id);
        }
        pendingDynamicBuildings.length = 0;
        for (const [id, building] of nearby) {
          if (dynamicBuildingColliders.has(id) || !hasStreetBuildingCollision(building)) continue;
          // Build immediate colliders only for close buildings (< 48m); amortize outer ring (48-135m) at 8/frame
          // so driving through dense urban-village alleys stays silky smooth with zero Rapier spikes!
          if (footprintBoundsDistance(building.footprint, focus.x, focus.z) <= 48) {
            dynamicBuildingColliders.set(id, { source: building, colliders: addBuildingColliders(w, [building]) });
          } else {
            pendingDynamicBuildings.push(building);
          }
        }
        for (const [id, line] of nearbyStreetLines) {
          if (dynamicStreetLineColliders.has(id)) continue;
          dynamicStreetLineColliders.set(id, { source: line, colliders: addStreetLineColliders(w, [line]) });
        }
        refreshLandmarkColliders(focus);
        lastDynamicColliderFocus = { x: focus.x, z: focus.z };
      };
      refreshFullDetailColliders(anchors.playerSpawn);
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
      if (savedMatchesRegion && Number.isFinite(initialSave.yaw)) {
        scene2.setYaw(initialSave.yaw!, true);
      } else {
        scene2.setYaw(
          Math.atan2(
            -(firstLandmark.x - anchors.playerSpawn.x),
            -(firstLandmark.z - anchors.playerSpawn.z),
          ),
        );
      }
      const streetscape = createStreetscape(scene, { ...city, streetLines: [] }, scene2.warmObject, w);
      streamedStreetBarriers = createStreamedStreetBarriers(scene, city.streetLines ?? [], undefined, true);
      const mappedSigns = createMappedStreetSigns(scene, w, city, materials.nameLabels);
      const elevatedRoads = createElevatedRoads(scene, w, city.roads);
      let mountainHeightFn: ((x: number, z: number) => number | null) | null = null;
      const terrainHeightAt = (x: number, z: number) => {
        const gY = scene2.groundHeightAt(x, z);
        const mY = mountainHeightFn?.(x, z);
        return mY !== null && mY !== undefined && mY > gY ? mY : gY;
      };
      const amenities = createStreetAmenities(
        scene,
        city,
        scene2.groundHeightAt,
        w,
        (x, z) => {
          const deckY = elevatedRoads.deckHeightAt(x, z);
          return deckY !== null && deckY > 0.12 && deckY < 7.2;
        },
      );
      g.nearbyBusStop = () => {
        const position = body?.position();
        return position ? amenities.nearestStop(position.x, position.z) : null;
      };
      g.busDestinations = amenities.busDestinations;
      void loadBusRoutes().then((routes) => amenities.setBusRoutes(routes));
      const worldBus = createWorldEventBus();
      const traffic = createTraffic(scene, city.roads, streetscape.signals, {
        warmObject: scene2.warmObject,
        physics: w,
        onTrafficBlocked: (ev) => {
          if (ev.stage === "honk") {
            sfx("horn");
            worldBus.emit({ type: "vehicle_honk", pos: { x: ev.x, z: ev.z }, radius: 22, severity: 0.35 });
          }
          setHud((h) => ({ ...h, toast: ev.message }));
        },
      });
      trafficCongestionRef.current = () => traffic.getCongestionZones();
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
      gbaBuildingKit = createGbaBuildingKitController(scene);
      gbaBuildingKit.setCity(renderCity);
      gbaBuildingKit.update(anchors.playerSpawn.x, anchors.playerSpawn.z, true);
      (g as unknown as Record<string, unknown>).gbaBuildingKit = gbaBuildingKit;
      streamer = createStreamer(anchors.playerSpawn);
      let waterfowl: ReturnType<typeof createWaterfowl> | null = null;
      let zoo: ReturnType<typeof createZoo> | null = null;
      let lastUrbanLifeFocus = { x: anchors.playerSpawn.x, z: anchors.playerSpawn.z };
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
          const includeBaseCity = cityId === regionIdRef.current && Math.hypot(focus.x, focus.z) < 2500;
          const snapshot = createCitySceneSnapshot(includeBaseCity ? city : createEmptySliceCity(), detailTiles, ++citySceneRevision, _center);
          // From this point on, all tile-driven systems read this exact city
          // snapshot. No subsystem independently merges the detail cells.
          renderCity = snapshot.city;
          liveRoadsRef.current = snapshot.city.roads;
          if (tiles.length) initialParkingCity = null;
          const steps: Array<[string, () => void]> = [
            ["streetRadar", () => {
              setStreetRadarCity(snapshot.city);
              setRegionalMarks(cityMapLabels(snapshot.city));
            }],
            ["metroAndSigns", () => {
              metroEntrances.setCity(snapshot.city, [...metroSites.values()]);
              mappedSigns.setCity(snapshot.city);
            }],
            ["amenities", () => {
              amenities.setCity(snapshot.city);
            }],
            ["elevatedRoads", () => {
              elevatedRoads.setRoads(snapshot.city.roads);
            }],
            ["colliders", () => {
              refreshFullDetailColliders(focus);
            }],
            ["gbaBuildingKit", () => {
              gbaBuildingKit?.setCity(snapshot.city);
            }],
            ["chunkIndex", () => {
              streamer?.setCityData(snapshot.city);
            }],
          ];
          const tileInteriors = regionalInteriors;
          if (tiles.length && regionId !== cityId && _center !== regionalAnchorCell && tileInteriors && !tileInteriors.inside) {
            steps.push(["regionalInteriors", () => {
              const regionalCity = assignRegionalEntrances(snapshot.detailCity, regionId, focus);
              const enterableRoles = new Set(
                regionalCity.buildings
                  .map((b) => b.enterable?.role)
                  .filter((r): r is NonNullable<typeof r> => Boolean(r)),
              );
              if (!enterableRoles.has("office") || !enterableRoles.has("shop") || !enterableRoles.has("lobby")) {
                regionalAnchorCell = _center;
                return;
              }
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
            ["trafficRoutes", () => {
              const clearRoads = snapshot.city.roads.filter((road) =>
                !road.points.some(([rx, rz]) => isInsideTicketBoothFn(rx, rz, 3.0)),
              );
              traffic.setRoads(clearRoads, focus, snapshot.city.fixtures);
            }],
            ["commercialDoors", () => regionalInteriors?.setCommercialBuildings(commercialEntrances(snapshot.city, focus))],
            ["roadNav", () => roadNav?.setRoadsProgressive(snapshot.city.roads, { ...focus, y: 0 }, snapshot.city.buildings, snapshot.city.fixtures)],
            ["npcRoads", () => streamedNpcGroup?.setLocalRoads(snapshot.city.roads, { ...focus, y: 0 }, snapshot.city.fixtures)],
            ["groundCover", () => {
              streamedGroundCover?.dispose();
              streamedGroundCover = tiles.length ? createStreamedGroundCover(scene, snapshot.city, baseAreaIds, baseWaterwayIds, true) : null;
            }],
            ["wildlifeAreas", () => {
              waterfowl?.setAreas(snapshot.city.greenAreas ?? [], snapshot.city.waterways ?? [], snapshot.city.roads ?? []);
              zoo?.setAreas(snapshot.city.greenAreas ?? []);
            }],
            ["urbanLifeCity", () => {
              if (Math.hypot(focus.x - lastUrbanLifeFocus.x, focus.z - lastUrbanLifeFocus.z) > 450) {
                lastUrbanLifeFocus = { x: focus.x, z: focus.z };
                g.urbanLife?.setCity(snapshot.city);
              }
            }],
            ["barriers", () => {
              streamedStreetBarriers?.dispose();
              streamedStreetBarriers = createStreamedStreetBarriers(scene, snapshot.city.streetLines ?? [], undefined, true);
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

      // Load the two multi-material character rigs:
      //   1. remy.glb (lightweight 20.4k verts, 1.6 MB — default male hero & crowd NPCs)
      //   2. athletic_man.glb (Ara 3D Gen female athletic model, 11-channel PBR)
      // The blurry single-atlas michelle.glb has been removed from the project.
      const [heroRig, femaleHeroRig, bossHeroRig, preloadedRemy] = await rigPreloadPromise;
      const altRig = heroRig.variant === "remy" ? heroRig : (preloadedRemy ?? await loadCharacterRig("remy"));
      const rig = heroRig;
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
      const primaryRig = heroRig.kind === "glb" ? heroRig : rig;
      g.rigKind = primaryRig.kind;
      traffic.setRiderRig(altRig);
      const savedHeroCustom = loadCharacterCustomization();
      const initialEffectiveCfg = customizationWithCareerOverlay(
        savedHeroCustom,
        activeLifePathId,
        playerProfileRef.current.wearCareerUniform,
      );
      const initialLook = customizationToHeroLook(initialEffectiveCfg);
      const startRig = initialLook.variant === "athletic_man" && femaleHeroRig.kind === "glb"
        ? femaleHeroRig
        : initialLook.variant === "npc_boss" && bossHeroRig.kind === "glb"
          ? bossHeroRig
          : primaryRig;
      actor = startRig.createActor({
        faceSeed: initialLook.faceSeed,
        gender: initialLook.gender,
        hairStyle: initialLook.hairStyle,
        hairColor: initialLook.hairColor,
        skinTone: initialLook.skinTone,
        shirt: initialLook.shirt,
        pants: initialLook.pants,
        build: initialLook.build,
        height: initialLook.height,
      });
      applyCharacterCustomization(actor.group, initialEffectiveCfg);
      actor.group.position.set(anchors.playerSpawn.x, 0, anchors.playerSpawn.z);
      scene.add(actor.group);
      g.playerActor = actor;
      g.applyHeroIdentity = async (lifePathId: string) => {
        if (cancelled || !body || vehicle.driving) return;
        const latestCustom = loadCharacterCustomization();
        const mergedCfg = customizationWithCareerOverlay(
          latestCustom,
          lifePathId,
          playerProfileRef.current.wearCareerUniform,
        );
        const look = customizationToHeroLook(mergedCfg);
        const targetRig = look.variant === "athletic_man"
          ? femaleHeroRig
          : look.variant === "npc_boss"
            ? bossHeroRig
            : rig;
        const loadedRig = targetRig.kind === "glb" ? targetRig : await loadCharacterRig(look.variant);
        if (cancelled || !body) return;
        const prevPos = actor?.group.position.clone() ?? new THREE.Vector3(anchors.playerSpawn.x, 0, anchors.playerSpawn.z);
        const prevRot = actor?.group.rotation.y ?? 0;
        const wasVisible = actor?.group.visible ?? true;
        if (actor) {
          scene.remove(actor.group);
          actor.dispose();
        }
        actor = loadedRig.createActor({
          faceSeed: look.faceSeed,
          gender: look.gender,
          hairStyle: look.hairStyle,
          hairColor: look.hairColor,
          skinTone: look.skinTone,
          shirt: look.shirt,
          pants: look.pants,
          build: look.build,
          height: look.height,
        });
        applyCharacterCustomization(actor.group, mergedCfg);
        actor.group.position.copy(prevPos);
        actor.group.rotation.y = prevRot;
        actor.group.visible = wasVisible;
        scene.add(actor.group);
        g.playerActor = actor;
        g.rigKind = loadedRig.kind;
        vehicle.setRider(actor.group);
        character?.dispose();
        character = makeCharacter(body);
        g.character = character;
        urbanLife.setEquippedWeapon(urbanLife.getEquippedWeapon().id, actor.group);
      };
      g.switchHeroVariant = async (nextVariant: CharacterVariant) => {
        if (cancelled || !body || vehicle.driving) return;
        const targetRig =
          nextVariant === "athletic_man"
            ? femaleHeroRig
            : nextVariant === "remy"
              ? altRig
              : rig;
        const loadedRig = targetRig.kind === "glb" ? targetRig : await loadCharacterRig(nextVariant);
        if (cancelled || !body) return;
        const prevPos = actor?.group.position.clone() ?? new THREE.Vector3(anchors.playerSpawn.x, 0, anchors.playerSpawn.z);
        const prevRot = actor?.group.rotation.y ?? 0;
        const wasVisible = actor?.group.visible ?? true;
        if (actor) {
          scene.remove(actor.group);
          actor.dispose();
        }
        const isFemaleVariant = nextVariant === "michelle" || nextVariant === "athletic_man";
        actor = loadedRig.createActor({
          faceSeed: "slice-player",
          gender: isFemaleVariant ? "female" : "male",
          hairStyle: isFemaleVariant ? "long" : "cropped",
          shirt: 0x4a7fb5,
          pants: 0x3a3f4a,
        });
        actor.group.position.copy(prevPos);
        actor.group.rotation.y = prevRot;
        actor.group.visible = wasVisible;
        scene.add(actor.group);
        g.playerActor = actor;
        g.rigKind = loadedRig.kind;
        vehicle.setRider(actor.group);
        character?.dispose();
        character = makeCharacter(body);
        g.character = character;
        urbanLife.setEquippedWeapon(urbanLife.getEquippedWeapon().id, actor.group);
      };
      let activeStudioVariant: CharacterVariant = initialLook.variant;
      g.applyHeroCustomization = async (cfg: CharacterCustomization) => {
        if (cancelled || !body) return;
        if (cfg.variant !== activeStudioVariant && !vehicle.driving) {
          activeStudioVariant = cfg.variant;
          const targetRig =
            cfg.variant === "athletic_man"
              ? femaleHeroRig
              : cfg.variant === "npc_boss"
                ? bossHeroRig
                : rig;
          const loadedRig = targetRig.kind === "glb" ? targetRig : await loadCharacterRig(cfg.variant);
          if (cancelled || !body) return;
          const prevPos = actor?.group.position.clone() ?? new THREE.Vector3(anchors.playerSpawn.x, 0, anchors.playerSpawn.z);
          const prevRot = actor?.group.rotation.y ?? 0;
          const wasVisible = actor?.group.visible ?? true;
          if (actor) {
            scene.remove(actor.group);
            actor.dispose();
          }
          const look = customizationToHeroLook(cfg);
          actor = loadedRig.createActor({
            faceSeed: look.faceSeed,
            gender: look.gender,
            hairStyle: look.hairStyle,
            hairColor: look.hairColor,
            skinTone: look.skinTone,
            shirt: look.shirt,
            pants: look.pants,
            build: look.build,
            height: look.height,
          });
          actor.group.position.copy(prevPos);
          actor.group.rotation.y = prevRot;
          actor.group.visible = wasVisible;
          scene.add(actor.group);
          g.playerActor = actor;
          g.rigKind = loadedRig.kind;
          vehicle.setRider(actor.group);
          character?.dispose();
          character = makeCharacter(body);
          g.character = character;
          urbanLife.setEquippedWeapon(urbanLife.getEquippedWeapon().id, actor.group);
        }
        if (actor) {
          applyCharacterCustomization(actor.group, cfg);
          vehicle.syncRiderFit();
        }
      };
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
      // Male crowd NPCs use lightweight multi-material remy.glb (20k verts);
      // named female NPCs like 小美 use the real female GLB rig (capped at 4 in npcs.ts for 60+ FPS).
      const npcRigs = [altRig, femaleHeroRig, bossHeroRig, heroRig].filter((r, i, arr) =>
        r.kind === "glb" && arr.findIndex((x) => x.variant === r.variant) === i,
      );
      if (!npcRigs.length) npcRigs.push(altRig);
      let isInsideTicketBoothFn: (x: number, z: number, pad: number) => boolean = () => false;
      let isInsideBuildingFn: (x: number, z: number, pad: number) => boolean = () => false;
      const npcs = createNpcGroup({
        scene,
        physics: w,
        // Ground pedestrians walk on layer-0 ground terrain only (NEVER elevated viaduct decks!)
        groundHeight: terrainHeightAt,
        rig: altRig,
        rigs: npcRigs,
        crowd,
        nav,
        isRoadBlocked: (a, b) => {
          if (roadNav?.blocksSegment(a, b)) return true;
          for (const t of [0, 0.25, 0.5, 0.75, 1]) {
            const px = a[0] + (b[0] - a[0]) * t;
            const pz = a[1] + (b[1] - a[1]) * t;
            if (isInsideTicketBoothFn(px, pz, 0.9) || isInsideBuildingFn(px, pz, 0.65)) return true;
          }
          return false;
        },
        isObstaclePoint: (x, z, pad = 0.6) => isInsideTicketBoothFn(x, z, pad) || isInsideBuildingFn(x, z, pad),
        isPedestrianCrossingOpen: (point, heading) => traffic.isPedestrianCrossingOpen(point, heading),
        cast: buildSliceCast(npcAnchors, cityId),
        playerName: playerProfileRef.current.name,
        memories: initialSave.npcMemoriesByRegion?.[regionId] ??
          (initialLegacyRegion === regionId ? initialSave.npcMemories : undefined),
        onBrawlHit: (ev) => {
          g.urbanLife?.spawnBloodBurst(ev.to, ev.weapon === "pistol" ? 1.2 : 0.9);
          g.urbanLife?.spawnHitSparks(ev.to, ev.weapon === "pistol" ? 0xffd166 : 0x00e5ff);
          playCombatSfx(ev.weapon === "pistol" ? "pistol" : "hit");
          if (ev.killed) {
            setHud((h) => ({ ...h, toast: `🥊 街头火拼：${ev.attackerName} 用${ev.weapon === "pistol" ? "手枪" : ev.weapon === "knife" ? "双刀" : ev.weapon === "staff" ? "长棍" : "拳脚"}击倒了 ${ev.targetName}！` }));
          }
        },
        onNpcVehicleInjured: (info) => {
          npcs.triggerCombatPanic({ x: info.x, z: info.z }, 16, false);
          g.cityLaw?.dispatchAmbulance({ x: info.x, z: info.z }, "npc");
          setHud((h) => ({
            ...h,
            toast: `🚑 市民【${info.name}】被撞倒受伤无法起身！路人已紧急拨打 120，救护车正闪灯赶赴现场！`,
          }));
        },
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
      g.respawnPlayer = respawnPlayer;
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
      // Low-poly roadside box stalls & block-figure vendors intentionally removed (AGENTS.md clean street standard)
      const market: NightMarket | null = null;
      g.market = market;
      const urbanLife = createGbaUrbanLife(scene, city, scene2.groundHeightAt, npcRigs);
      g.urbanLife = urbanLife;
      installMeshBvh();
      const vehicleDamage = createVehicleDamageSystem(scene);
      const socialMemory = new SocialMemoryStream();
      const socialEthics = createSocialEthicsEngine();
      const careerLoop = createCareerStoryLoop();
      // Pass empty baseSignals so `streetMicroEcology` renders clean sidewalk-mounted Shenzhen
      // overhead L-cantilever gantries (with 3D LED countdowns) + pedestrian signals uniformly
      // across ALL intersections including the Nanshan High-Tech Park base slice!
      const streetMicroEcology = createStreetMicroEcology(scene, scene2.groundHeightAt, [], w);
      const isInsideAnyBuilding = (x: number, z: number, pad = 1.4): boolean => {
        for (const b of renderCity.buildings) {
          const fp = b.footprint;
          if (!fp || fp.length < 3) continue;
          let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
          for (const p of fp) {
            if (p[0] < minX) minX = p[0];
            if (p[0] > maxX) maxX = p[0];
            if (p[1] < minZ) minZ = p[1];
            if (p[1] > maxZ) maxZ = p[1];
          }
          if (x >= minX - pad && x <= maxX + pad && z >= minZ - pad && z <= maxZ + pad) return true;
        }
        return false;
      };
      const constructionZones = createConstructionZonesSystem(scene, scene2.groundHeightAt, isInsideAnyBuilding);
      const scenicAttractions = createScenicAttractionsSystem(
        scene,
        scene2.groundHeightAt,
        {
          x: anchors.playerSpawn.x,
          z: anchors.playerSpawn.z,
        },
        w,
        (x, z) => Boolean(coastData && isCoastalWater(coastData, x, z)),
      );
      const scenicPhysicalWorld = createScenicPhysicalWorldSystem(scene, scene2.groundHeightAt);
      const rooftopRaycaster = new THREE.Raycaster();
      const rooftopMeshBox = new THREE.Box3();
      const castGbaBuildingRay = (origin: THREE.Vector3, direction: THREE.Vector3, distance: number): number | null => {
        let bestToi = w.castBuildingRay(origin, direction, distance);
        // Downward rooftop probe: also raycast loaded GBA Pro-Blocks (352,987 buildings) & 100 Iconic Landmarks!
        if (direction.y < -0.85) {
          rooftopRaycaster.set(origin, direction);
          rooftopRaycaster.near = 0.05;
          rooftopRaycaster.far = bestToi !== null ? bestToi : distance;
          const candidates: THREE.Object3D[] = [];
          for (const rootName of ["world2-gba-pro-blocks", "gba-11city-landmarks"]) {
            const grp = scene.getObjectByName(rootName);
            if (!grp || !grp.visible) continue;
            grp.traverse((obj) => {
              if (!(obj instanceof THREE.Mesh) || !obj.visible || !obj.geometry) return;
              if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
              if (!obj.geometry.boundingBox) return;
              rooftopMeshBox.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld);
              if (
                origin.x >= rooftopMeshBox.min.x - 1.5 && origin.x <= rooftopMeshBox.max.x + 1.5 &&
                origin.z >= rooftopMeshBox.min.z - 1.5 && origin.z <= rooftopMeshBox.max.z + 1.5 &&
                rooftopMeshBox.max.y <= origin.y + 0.5 && rooftopMeshBox.max.y >= origin.y - distance
              ) {
                candidates.push(obj);
              }
            });
          }
          if (candidates.length > 0) {
            const hits = rooftopRaycaster.intersectObjects(candidates, false);
            if (hits.length > 0 && hits[0]!.distance <= distance) {
              bestToi = bestToi === null ? hits[0]!.distance : Math.min(bestToi, hits[0]!.distance);
            }
          }
        }
        return bestToi;
      };
      const aviationAndSports = createAviationAndSportsSystem(
        scene,
        scene2.groundHeightAt,
        castGbaBuildingRay,
        (origin, direction, distance, radius) => w.castSurfaceObstacleRay(origin, direction, distance, radius),
        w,
      );
      const ticketBoothBounds = scenicAttractions.ticketBoothBounds;
      for (const { bounds } of ticketBoothBounds) {
        const half = bounds.getSize(new THREE.Vector3()).multiplyScalar(0.5);
        const center = bounds.getCenter(new THREE.Vector3());
        w.markBuildingCollider(w.world.createCollider(w.rapier.ColliderDesc.cuboid(half.x, half.y, half.z)
          .setTranslation(center.x, center.y, center.z)));
      }
      const stationDeckBounds = scenicAttractions.stationDeckBounds ?? [];
      const isInsideTicketBooth = (x: number, z: number, pad: number) =>
        ticketBoothBounds.some(({ bounds: { min, max }, blocksGround }) =>
          blocksGround &&
          x >= min.x - pad && x <= max.x + pad && z >= min.z - pad && z <= max.z + pad) ||
        stationDeckBounds.some(({ min, max }) =>
          x >= min.x - pad && x <= max.x + pad && z >= min.z - pad && z <= max.z + pad);
      isInsideTicketBoothFn = isInsideTicketBooth;
      mountainHeightFn = scenicAttractions.mountainHeightAt;
      scene2.setCameraGroundHeightAt(terrainHeightAt);
      // Seat 3 real rigged remy.glb companion NPCs inside the Ferris Wheel panoramic cabin!
      if (altRig.kind === "glb") {
        scenicAttractions.mountFerrisCompanions(altRig);
      }
      let scenicMountState: MountedActorState | null = null;
      const helicopterControls = new THREE.Vector4(0, 0, 0, 0);
      const lastPilotControls = new THREE.Vector4(0, 0, 0, 0);
      let pilotPoseTime = 0;
      let pilotPoseSettling = 0;
      let seatedBench: BenchSeat | null = null;
      const standUpFromBench = () => {
        if (!seatedBench) return;
        const exitX = seatedBench.exitX;
        const exitZ = seatedBench.exitZ;
        const exitY = seatedBench.floorY;
        seatedBench = null;
        body?.setMounted?.(false);
        body?.setPosition?.(exitX, exitY + 0.9, exitZ);
        actor?.setState("idle");
      };
      const sitOnSeat = (bench: BenchSeat) => {
        seatedBench = bench;
        body?.setMounted?.(true);
        body?.setPosition?.(bench.x, bench.floorY + 0.9, bench.z);
        if (actor) {
          actor.stopGesture?.();
          actor.group.position.set(bench.x, bench.floorY, bench.z);
          actor.setFacing(bench.yaw);
          actor.setState("sit");
        }
      };
      g.sitOnNearestBench = () => {
        if (seatedBench) {
          standUpFromBench();
          return "stood";
        }
        if (interiors.inside || vehicle.driving || scenicMountState) return "none";
        const curPos = body?.position() ?? { x: livePose.x, z: livePose.z };
        const bench = aviationAndSports.nearestActivitySeat?.(curPos.x, curPos.z, 5.5) ?? amenities.nearestBench(curPos.x, curPos.z, 4.5);
        if (!bench) return "none";
        sitOnSeat(bench);
        return "seated";
      };
      g.interactCamping = () => {
        if (aviationAndSports.snapshot().mode !== "camping" || interiors.inside || vehicle.driving || scenicMountState) return null;
        if (seatedBench) {
          standUpFromBench();
          return "已起身";
        }
        const pos = body?.position();
        if (!pos) return null;
        const interaction = aviationAndSports.interactAtCamp(pos.x, pos.z);
        if (!interaction) return "靠近帐篷入口或折叠椅再互动。";
        if (interaction.kind === "seat") {
          sitOnSeat(interaction.seat);
          return "坐在篝火旁。按 E 或移动起身。";
        }
        if (aviationAndSports.isCampTentZipped?.()) {
          aviationAndSports.toggleCampTentZipper?.(false);
        }
        body?.setPosition?.(interaction.x, interaction.y + (body?.centerOffset?.() ?? 0.9), interaction.z);
        frameCampView(interaction.entering);
        return interaction.entering ? "已进入帐篷。按 Z 可拉上/拉开拉链，走出门口或按 E 离开。" : "已走出帐篷";
      };
      g.sitAtCampTable = () => {
        if (aviationAndSports.snapshot().mode !== "camping" || interiors.inside || vehicle.driving || scenicMountState) return false;
        if (seatedBench) return true;
        if (campBedActive) leaveCampBed();
        const pos = body?.position();
        if (!pos) return false;
        const seat = aviationAndSports.nearestActivitySeat?.(pos.x, pos.z, 14);
        if (!seat) return false;
        sitOnSeat(seat);
        return true;
      };
      let campBedActive = false;
      const leaveCampBed = () => {
        if (!campBedActive) return;
        campBedActive = false;
        setCampBedLying(false);
        aviationAndSports.setCampBedCovered?.(false);
        actor?.setLyingDown?.(false);
        body?.setMounted?.(false);
        const bed = aviationAndSports.getCampBedPose?.();
        if (bed && body) {
          const floorY = bed.y - 0.36;
          body.setPosition(bed.exitX, floorY + (body.centerOffset?.() ?? 0.9), bed.exitZ);
          actor?.group.position.set(bed.exitX, floorY, bed.exitZ);
        }
      };
      g.toggleCampBed = () => {
        if (aviationAndSports.snapshot().mode !== "camping" || interiors.inside || vehicle.driving || scenicMountState) return null;
        if (campBedActive) {
          leaveCampBed();
          return { lying: false, toast: "🚶 已掀开被子起身！" };
        }
        const bed = aviationAndSports.getCampBedPose?.();
        if (!bed || !actor || !body) return null;
        if (seatedBench) standUpFromBench();
        campBedActive = true;
        body.setMounted?.(true);
        body.setPosition(bed.x, bed.y + 0.5, bed.z);
        actor.group.position.set(bed.x, bed.y, bed.z);
        actor.setFacing(bed.yaw);
        actor.setLyingDown?.(true, {
          inBed: true,
          ...(bed.shoeX !== undefined && bed.shoeY !== undefined && bed.shoeZ !== undefined
            ? { shoeSpot: { x: bed.shoeX, y: bed.shoeY, z: bed.shoeZ, yaw: bed.shoeYaw } }
            : {}),
        });
        aviationAndSports.setCampBedCovered?.(true);
        needs.rest();
        setHud((h) => ({ ...h, energy: needs.energy, mood: needs.mood }));
        return { lying: true, toast: "🛏️ 已躺进露营大床盖好被子，听着海浪慢慢恢复精力！按 L 或移动起身。" };
      };
      g.toggleCampZipper = (force) => {
        if (aviationAndSports.snapshot().mode !== "camping" || interiors.inside || vehicle.driving || scenicMountState) return null;
        const zipped = aviationAndSports.toggleCampTentZipper?.(force) ?? false;
        return {
          zipped,
          toast: zipped ? "🤐 帐篷拉链已拉上，防风保暖！按 Z 拉开。" : "⛺ 帐篷拉链已拉开，可自由进出。",
        };
      };
      const frameCampView = (entering: boolean) => {
        const yaw = entering ? Math.PI : 0;
        character?.syncFacing?.(yaw);
        scene2.setYaw(yaw + Math.PI, true);
      };
      g.constructionZones = constructionZones;
      g.scenicAttractions = scenicAttractions;
      g.scenicPhysicalWorld = scenicPhysicalWorld;
      g.aviationAndSports = aviationAndSports;
      g.groundHeightAt = scene2.groundHeightAt;
      let scenicUiSyncAcc = 0;
      let lastScenicUiSig = "";
      let lastAvUiSig = "";
      let lastCareerUiSig = "";
      g.findOutdoorVenue = async (mode, origin) => {
        if (!coastData) return null;
        const water = (x: number, z: number) => isCoastalWater(coastData, x, z);
        if (mode === "scuba_diving") {
          const site = findDiveWater(origin, water);
          return site ? { ...site, returnPoint: nearestCoastalLand(coastData, origin.x, origin.z) ?? undefined } : null;
        }
        if (!fullCityTileIndex) return null;
        if (mode === "camping" || mode === "beach_concert") {
          const land = nearestCoastalLand(coastData, origin.x, origin.z);
          if (!land) return null;
          origin = land;
        }
        const size = fullCityTileIndex.cellSizeM;
        const keys: string[] = [];
        const radius = OUTDOOR_SEARCH_RADIUS + 25;
        for (let x = Math.floor((origin.x - radius) / size); x <= Math.floor((origin.x + radius) / size); x++) {
          for (let z = Math.floor((origin.z - radius) / size); z <= Math.floor((origin.z + radius) / size); z++) {
            const key = `${x},${z}`;
            if (fullCityTileIndex.cells.includes(key)) keys.push(key);
          }
        }
        if (!keys.length) return null;
        const tiles = await Promise.all(keys.map((key) => loadFullCityTile(key))).catch(() => null);
        if (!tiles) return null;
        const overlapsSearch = (points: [number, number][]) => {
          const bounds = footprintBBox(points);
          return bounds.minX < origin.x + radius && bounds.maxX > origin.x - radius &&
            bounds.minZ < origin.z + radius && bounds.maxZ > origin.z - radius;
        };
        const roads = tiles.flatMap((tile) => tile.roads).filter((road) => overlapsSearch(road.points));
        const buildings = tiles.flatMap((tile) => tile.buildings).filter((building) => overlapsSearch(building.footprint));
        const car = mode === "beach_concert" && g.vehicle && !g.vehicle.isStowed?.()
          ? g.vehicle.carGroup.position.clone()
          : null;
        return findOutdoorVenue(mode === "beach_concert" ? "camping" : mode, origin, roads, water, (x, z, radius) =>
          (car !== null && Math.hypot(x - car.x, z - car.z) < radius + 3) ||
          buildings.some(({ footprint }) => ringContains(footprint, x, z) || ringDistance(footprint, x, z) < radius));
      };
      g.findClearVenueAnchor = (x: number, z: number, clearance = 13.5) => {
        const isClear = (px: number, pz: number) =>
          !isInsideAnyBuilding(px, pz, clearance) && !isInsideAnyBuilding(px, pz + 9.2, 2.2);
        if (isClear(x, z)) return { x, z };
        for (let r = 12; r <= 120; r += 10) {
          for (let a = 0; a < 16; a++) {
            const ang = (a / 16) * Math.PI * 2;
            const cx = x + Math.cos(ang) * r;
            const cz = z + Math.sin(ang) * r;
            if (isClear(cx, cz)) return { x: cx, z: cz };
          }
        }
        return { x, z };
      };
      g.teleportTo = (x: number, z: number, floorY?: number) => {
        standUpFromBench();
        if (vehicle.driving) vehicle.exit();
        let safeX = x;
        let safeZ = z;
        // Guarantee teleport NEVER lands inside an existing OSM building footprint!
        const blocked = (px: number, pz: number) =>
          isInsideAnyBuilding(px, pz, 1.5) || isInsideTicketBooth(px, pz, 0.45);
        if (floorY === undefined && blocked(safeX, safeZ)) {
          let found = false;
          for (let r = 6; r <= 60 && !found; r += 6) {
            for (let a = 0; a < 12; a++) {
              const ang = (a / 12) * Math.PI * 2;
              const cx = x + Math.cos(ang) * r;
              const cz = z + Math.sin(ang) * r;
              if (!blocked(cx, cz)) {
                safeX = cx;
                safeZ = cz;
                found = true;
                break;
              }
            }
          }
        }
        if (scenicMountState) {
          unmountActorFromSocket(scenicMountState, scene, { x: safeX, z: safeZ });
          scenicMountState = null;
        }
        body?.setMounted?.(false);
        saveLastSpawnMode("outdoor");
        respawnPlayer(safeX, safeZ, floorY ?? terrainHeightAt(safeX, safeZ));
        // Keep active GBA city badge synchronized on every teleport (scenic, HSR, aviation, etc.)
        const nearestCity = nearestDestinationForPos(safeX, safeZ);
        if (regionIdRef.current !== nearestCity.id) {
          regionIdRef.current = nearestCity.id;
          setRegionId(nearestCity.id);
        }
      };
      let careerEvalAcc = 0;
      // Systemic World Reaction Subscribers (GTA 6 / RDR2 Event-Driven Architecture + AI-Town Social Memory + Civic Ethics):
      worldBus.on("*", (ev) => {
        const res = socialEthics.onWorldEvent(ev);
        if (res.notice) {
          setHud((h) => ({ ...h, toast: res.notice! }));
        }
      });
      worldBus.on("vehicle_honk", (ev) => {
        // Common sense: nearby pedestrians step aside promptly when a vehicle honks
        npcs.triggerCombatPanic(ev.pos, ev.radius, false);
      });
      worldBus.on("aim_threat", (ev) => {
        npcs.triggerCombatPanic(ev.pos, ev.radius, false);
        socialMemory.remember("aim_threat", "街头出现持枪威胁", ev.pos, 7);
      });
      worldBus.on("gunshot", (ev) => {
        npcs.triggerCombatPanic(ev.pos, ev.radius, ev.severity >= 0.9);
        socialMemory.remember("gunshot", "街区传出枪声，市民四散避险", ev.pos, 9);
      });
      worldBus.on("melee_hit", (ev) => {
        npcs.triggerCombatPanic(ev.pos, ev.radius, false);
        socialMemory.remember("melee_hit", `${ev.actorName ?? "街头路人"}发生肢体冲突`, ev.pos, 6);
        if (ev.retaliates && !wastedRef.current) {
          window.setTimeout(() => {
            if (!cancelled && !wastedRef.current && !cityLaw.snapshot().cuffsLocked) {
              applyPlayerDamageRef.current(8, `${ev.actorName ?? "激怒的路人"}挥拳反击`);
            }
          }, 340);
        }
      });
      worldBus.on("explosion", (ev) => {
        npcs.triggerCombatPanic(ev.pos, ev.radius, true);
        socialMemory.remember("explosion", "车辆发生剧烈爆炸起火，119消防赶往现场", ev.pos, 10);
        cityLaw.igniteFire(ev.pos);
        cityLaw.dispatchFiretruck(ev.pos);
        scene2.addCameraShake?.(1.0, 0.055);
      });
      const escortPoseRef: { current: { x: number; y: number; z: number; yaw: number } | null } = { current: null };
      const cityLaw: CityLawSystem = createCityLawSystem(scene, scene2.groundHeightAt, {
        physics: w,
        isWater: (x, z) => {
          // Fast-path: check O(1) coastal polygon & local waterways FIRST; only scan motor roads
          // as a culvert/bridge override if the point actually lies inside water (avoids scanning
          // thousands of roads on every dry-land driving frame!).
          let inWater = Boolean(coastData && isCoastalWater(coastData, x, z));
          if (!inWater) {
            const waterways = renderCity.waterways ?? [];
            for (let wi = 0; wi < waterways.length; wi++) {
              const pts = waterways[wi]!.points;
              if (!pts || pts.length < 2) continue;
              const halfW = Math.max(2.6, (waterways[wi]!.widthM ?? 6) * 0.5);
              const hwSq = halfW * halfW;
              for (let i = 0; i < pts.length - 1; i++) {
                const ax = pts[i]![0], az = pts[i]![1];
                const bx = pts[i + 1]![0], bz = pts[i + 1]![1];
                if (x < Math.min(ax, bx) - halfW || x > Math.max(ax, bx) + halfW ||
                    z < Math.min(az, bz) - halfW || z > Math.max(az, bz) + halfW) continue;
                const dx = bx - ax, dz = bz - az;
                const lenSq = dx * dx + dz * dz;
                const t = lenSq > 1e-4 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lenSq)) : 0;
                const px = ax + dx * t, pz = az + dz * t;
                if ((x - px) * (x - px) + (z - pz) * (z - pz) <= hwSq) {
                  inWater = true;
                  break;
                }
              }
              if (inWater) break;
            }
          }
          if (!inWater) return false;
          // Never treat mapped dry coastal plazas/piers/parks/parking/aprons as impassable water
          for (const area of renderCity.greenAreas ?? []) {
            if (!/pedestrian_area|parking|plaza|pier|apron|park|garden|pitch|marina/i.test(area.kind)) continue;
            if (area.footprint.length >= 3 && ringContains(area.footprint, x, z)) return false;
          }
          // Never treat an active mapped asphalt motor road as impassable water (guards against coarse coastal polygons / culverts)
          // Fast-reject roads far from (x, z) so coastal police lookahead probes stay O(1) (<0.02ms) instead of scanning every road in the city!
          for (let ri = 0; ri < renderCity.roads.length; ri++) {
            const r = renderCity.roads[ri]!;
            if ((r.layer ?? 0) !== 0 || /footway|pedestrian|path|steps|cycleway/.test(r.kind)) continue;
            const pts = r.points;
            if (pts.length < 2) continue;
            const p0 = pts[0]!;
            const pLast = pts[pts.length - 1]!;
            if (Math.abs(p0[0] - x) > 900 && Math.abs(pLast[0] - x) > 900) continue;
            if (Math.abs(p0[1] - z) > 900 && Math.abs(pLast[1] - z) > 900) continue;
            const rw = Math.max(4.5, (r.widthM ?? 8) * 0.5) + 2.2;
            const rwSq = rw * rw;
            for (let i = 1; i < pts.length; i++) {
              const ax = pts[i - 1]![0], az = pts[i - 1]![1];
              const bx = pts[i]![0], bz = pts[i]![1];
              if (x < Math.min(ax, bx) - rw || x > Math.max(ax, bx) + rw ||
                  z < Math.min(az, bz) - rw || z > Math.max(az, bz) + rw) continue;
              const dx = bx - ax, dz = bz - az;
              const l2 = dx * dx + dz * dz;
              const t = l2 > 1e-6 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
              const ddx = x - (ax + dx * t), ddz = z - (az + dz * t);
              if (ddx * ddx + ddz * ddz <= rwSq) return false;
            }
          }
          return true;
        },
        isBlocked: (x, z, radius = 1.6) => {
          if (isInsideTicketBooth(x, z, radius)) return true;
          if (constructionZones.isBlocked(x, z, radius)) return true;
          const idx = getSpatialIndex();
          const gx0 = Math.floor((x - radius) / SPATIAL_CELL), gx1 = Math.floor((x + radius) / SPATIAL_CELL);
          const gz0 = Math.floor((z - radius) / SPATIAL_CELL), gz1 = Math.floor((z + radius) / SPATIAL_CELL);
          for (let gx = gx0; gx <= gx1; gx++) {
            for (let gz = gz0; gz <= gz1; gz++) {
              const bList = idx.buildings.get(`${gx},${gz}`);
              if (bList) {
                for (let i = 0; i < bList.length; i++) {
                  const b = bList[i]!;
                  if (x < b.minX - radius || x > b.maxX + radius || z < b.minZ - radius || z > b.maxZ + radius) continue;
                  if (ringContains(b.fp, x, z) || ringDistance(b.fp, x, z) < radius) return true;
                }
              }
            }
          }
          // Check real mapped fences, walls & guard rails (respecting open gate runs!)
          const r2 = radius * radius;
          for (let gx = gx0; gx <= gx1; gx++) {
            for (let gz = gz0; gz <= gz1; gz++) {
              const lList = idx.lines.get(`${gx},${gz}`);
              if (!lList) continue;
              for (let i = 0; i < lList.length; i++) {
                const s = lList[i]!;
                const dx = s.bx - s.ax, dz = s.bz - s.az;
                const len2 = dx * dx + dz * dz;
                const t = len2 > 1e-6 ? Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / len2)) : 0;
                const px = s.ax + dx * t - x;
                const pz = s.az + dz * t - z;
                if (px * px + pz * pz < r2) return true;
              }
            }
          }
          return false;
        },
        nearestRoadPoint: (x, z) => {
          let best: { x: number; z: number } | null = null;
          let bestD2 = 36 * 36;
          for (const r of renderCity.roads) {
            if (!r.points || r.points.length < 2 || /footway|path|steps|cycleway/.test(r.kind)) continue;
            for (const pt of r.points) {
              const dx = pt[0] - x;
              const dz = pt[1] - z;
              const d2 = dx * dx + dz * dz;
              if (d2 < bestD2) { bestD2 = d2; best = { x: pt[0], z: pt[1] }; }
            }
          }
          return best;
        },
        onPoliceDispatching(reason, stars) {
          setHud((h) => ({
            ...h,
            toast: `📞 现场目击者已拨打 110 报警（${reason} · ${"★".repeat(stars)}），警车正鸣笛赶赴现场…`,
          }));
        },
        onChaseEscaped() {
          setHud((h) => ({
            ...h,
            toast: "🏃 你成功甩开了徒步追捕的警员！警车正重新合围搜捕…",
          }));
        },
        onCuffingStart(stars, officerX, officerZ) {
          if (vehicle.driving && vehicle.body.speedKmh() < 9) vehicle.exit();
          // Player keeps full freedom: stand still to surrender, sprint (Shift) to outrun the chasing officer,
          // or fight back (Left Click / J) to resist arrest!
          const pp = body?.position();
          if (pp && actor && !vehicle.driving) {
            actor.setFacing(Math.atan2(officerX - pp.x, officerZ - pp.z));
          }
          setHud((h) => ({
            ...h,
            toast: `👮 警员已下车徒步追捕 (${"★".repeat(stars)})！原地不动可配合调查，按 Shift 疾跑逃脱或按左键 / J 反抗！`,
          }));
        },
        onCuffsLocked() {
          // Physically confiscate ALL firearms/explosives & snap gleaming 3D silver handcuffs onto wrists!
          const seized = urbanLife.confiscateWeapons(actor?.group);
          lastConfiscatedCountRef.current = seized;
          setEquippedWeaponId("wing_chun");
          setAmmoUi({ ammo: 0, maxAmmo: 0, reloading: false });
          actor?.setWeaponPosture?.("cuffed", false);
          sfx("chime");
          if (actor?.group && !actor.group.getObjectByName("player-arrest-cuffs")) {
            const silver = new THREE.MeshStandardMaterial({ color: 0xd8e2ee, roughness: 0.18, metalness: 0.92 });
            const cuffGrp = new THREE.Group();
            cuffGrp.name = "player-arrest-cuffs";
            cuffGrp.position.set(0, 0.96, 0.22);
            for (const sx of [-0.056, 0.056]) {
              const ring = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.0075, 10, 20), silver);
              ring.rotation.x = Math.PI / 2;
              ring.position.set(sx, 0, 0);
              cuffGrp.add(ring);
            }
            for (const lx of [-0.014, 0, 0.014]) {
              const link = new THREE.Mesh(new THREE.TorusGeometry(0.009, 0.0028, 6, 12), silver);
              link.rotation.y = lx === 0 ? Math.PI / 2 : 0;
              link.position.set(lx, 0, 0);
              cuffGrp.add(link);
            }
            actor.group.add(cuffGrp);
          }
          setHud((h) => ({
            ...h,
            toast: seized > 0
              ? `⛓️ 已戴上手铐并依法收缴 ${seized} 件涉案枪械/违禁武器，正押送上警车前往公安分局…`
              : "⛓️ 「咔哒！」已戴上手铐，正押送上警车前往公安分局…",
          }));
        },
        onEscortStart(fine, stars) {
          if (vehicle.driving) vehicle.exit();
          body?.setMounted?.(true);
          character?.setActorVisible(false);
          playCombatSfx("wasted");
          setHud((h) => ({
            ...h,
            toast: `🚔 已被押上警车 (${"★".repeat(stars)})！正闪灯押送前往湾区公安分局拘留所（保释金 ¥${fine}）…`,
          }));
        },
        onEscortTick(x, y, z, yaw) {
          escortPoseRef.current = { x, y, z, yaw };
          body?.setPosition?.(x, y + 1.0, z);
        },
        onArrest(fine, stars) {
          escortPoseRef.current = null;
          if (vehicle.driving) vehicle.exit();
          body?.setMounted?.(false);
          character?.setActorVisible(true);
          // Physically deliver the suspect INSIDE the 3D Police Station Detention Cell!
          g.enterFilmSet?.({
            id: "police-jail-station",
            name: "湾区公安分局 · 拘留看守所",
            layout: "policeStation",
            role: "office",
            w: 14,
            d: 11,
            h: 4.0,
          });
          // Strict bail rule: NEVER release for free when broke, and 3★+ felonies require mandatory jail time!
          const sentenceSec = stars >= 4 ? 45 : stars === 3 ? 35 : stars === 2 ? 25 : 15;
          const seized = lastConfiscatedCountRef.current;
          setJailState({
            remainingSec: sentenceSec,
            totalSec: sentenceSec,
            bailAmount: fine,
            stars,
            confiscatedCount: seized,
          });
          if (jailTimerRef.current !== null) window.clearInterval(jailTimerRef.current);
          jailTimerRef.current = window.setInterval(() => {
            setJailState((prev) => {
              if (!prev) return null;
              if (prev.remainingSec <= 1) {
                if (jailTimerRef.current !== null) {
                  window.clearInterval(jailTimerRef.current);
                  jailTimerRef.current = null;
                }
                actor?.group.getObjectByName("player-arrest-cuffs")?.removeFromParent();
                actor?.setWeaponPosture?.("none", false);
                const outDoor = interiors.exit();
                if (outDoor) respawnPlayer(outDoor.x, outDoor.z, 0);
                sfx("chime");
                setHud((h) => ({
                  ...h,
                  toast: "🔓 拘留刑满释放！已解除手铐离开公安分局，请遵纪守法。",
                }));
                return null;
              }
              return { ...prev, remainingSec: prev.remainingSec - 1 };
            });
          }, 1000);
          sfx("fail");
          const canBailNow = stars <= 2 && ledger.money >= fine;
          setHud((h) => ({
            ...h,
            money: ledger.money,
            toast: canBailNow
              ? `🏛️ 已押入湾区公安分局拘留所 (${"★".repeat(stars)})！涉案武器已收缴，可缴纳 ¥${fine} 保释或服刑 ${sentenceSec}s`
              : `⛓️ 已押入湾区公安分局拘留所 (${"★".repeat(stars)})！${stars >= 3 ? "重罪不予保释" : `余额不足 ¥${fine} 无法保释`}，须服刑 ${sentenceSec} 秒！`,
          }));
        },
        onFine(amount, reason) {
          const paid = Math.min(amount, ledger.money);
          if (paid > 0) ledger.debit(paid);
          sfx("fail");
          setHud((h) => ({ ...h, money: ledger.money, toast: `🚨 ${reason} (-¥${paid})` }));
        },
        onPoliceShoot(damage, fromPos, isMilitary) {
          if (wastedRef.current || interiors.inside) return;
          playCombatSfx(isMilitary ? "shotgun" : "pistol");
          scene2.addCameraShake?.(isMilitary ? 0.55 : 0.22, 0.015);
          // Visible glowing police/military return-fire tracer beam toward the player
          const pp = vehicle.driving ? vehicle.body.position() : body?.position();
          if (pp) {
            const p0 = new THREE.Vector3(fromPos.x, fromPos.y, fromPos.z);
            const p1 = new THREE.Vector3(pp.x, pp.y + 0.35, pp.z);
            const len = Math.max(0.5, p0.distanceTo(p1));
            const tracer = new THREE.Mesh(
              new THREE.CylinderGeometry(isMilitary ? 0.045 : 0.018, isMilitary ? 0.045 : 0.018, len, 6),
              new THREE.MeshBasicMaterial({ color: isMilitary ? 0xff4d00 : 0xffd166, toneMapped: false }),
            );
            tracer.position.copy(p0).lerp(p1, 0.5);
            tracer.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p1.clone().sub(p0).normalize());
            scene.add(tracer);
            window.setTimeout(() => {
              scene.remove(tracer);
              tracer.geometry.dispose();
              (tracer.material as THREE.Material).dispose();
            }, 95);
          }
          // Vehicle armor absorbs 55% of gunfire while driving; on foot takes full damage!
          const effDmg = vehicle.driving ? Math.max(3, Math.round(damage * 0.45)) : damage;
          applyPlayerDamageRef.current(effDmg, isMilitary ? "军用装甲车火力压制命中" : "警方鸣枪还击命中");
        },
        onFireExtinguished() {
          sfx("chime");
          setHud((h) => ({ ...h, toast: "🚒 119 消防队已将现场明火扑灭，道路恢复安全！" }));
        },
        onFireHeatDamage(amount) {
          applyPlayerDamageRef.current(amount, "靠近火源灼伤");
        },
        onAmbulanceHealed(healAmount) {
          const nextHp = Math.min(100, playerHpRef.current + healAmount);
          playerHpRef.current = nextHp;
          setPlayerHp(nextHp);
          setBleedFlash(0);
          if (wastedRef.current) {
            wastedRef.current = false;
            setWastedState(null);
          }
          sfx("chime");
          setHud((h) => ({ ...h, toast: `🚑 120 急救车已抵达现场！紧急救治恢复 +${healAmount} HP（当前 ${nextHp}/100）` }));
        },
        onAmbulanceArrivedAtNpc() {
          setHud((h) => ({ ...h, toast: "🚑 120 救护车已抵达事故现场，医护人员正在为受伤市民紧急止血固定…" }));
        },
        onAmbulanceNpcRescued(rx, rz) {
          const rescuedName = npcs.resolveInjuredNear(rx, rz, 18);
          setHud((h) => ({
            ...h,
            toast: rescuedName
              ? `🏥 受伤市民【${rescuedName}】已稳妥转运上 120 救护车送往医院救治`
              : "🏥 伤者已由 120 救护车稳妥送往附近医院救治",
          }));
        },
      });
      const currentPlayerFocus = () => {
        const p = vehicle.driving ? vehicle.body.position() : body?.position();
        return { x: p?.x ?? anchors.playerSpawn.x, z: p?.z ?? anchors.playerSpawn.z };
      };
      dispatchFiretruckRef.current = () => {
        if (cityLaw.dispatchFiretruck(currentPlayerFocus())) {
          sfx("chime");
          setHud((h) => ({ ...h, toast: "🚒 已拨打 119！云梯消防车正鸣笛赶往火场喷水灭火…" }));
        }
      };
      emergencyActionRef.current = {
        call110() {
          cityLaw.dispatchPolicePatrol(currentPlayerFocus());
          sfx("chime");
          setHud((h) => ({ ...h, toast: "🚓 已拨打 110！巡逻警车正鸣笛赶往现场维持秩序…" }));
        },
        call119() {
          cityLaw.dispatchFiretruck(currentPlayerFocus());
          sfx("chime");
          setHud((h) => ({ ...h, toast: "🚒 已拨打 119！红白云梯消防车正鸣笛赶赴现场喷水灭火…" }));
        },
        call120() {
          cityLaw.dispatchAmbulance(currentPlayerFocus());
          sfx("chime");
          setHud((h) => ({ ...h, toast: "🚑 已拨打 120！急救救护车正闪灯赶往你身边实施现场救治…" }));
        },
        callMilitary() {
          cityLaw.triggerMilitaryAlert(currentPlayerFocus());
          sfx("fail");
          setHud((h) => ({ ...h, toast: "🪖 触发 5★ 最高警戒！2 辆 6×6 军用装甲车与警车正全城围堵！" }));
        },
        clearWanted() {
          cityLaw.clearWanted();
          sfx("chime");
          setHud((h) => ({ ...h, toast: "⭐ 已解除通缉与警戒，警车及军车已撤离。" }));
        },
      };
      const livingDiorama = createLivingDiorama(scene, city, regionId, scene2.groundHeightAt);
      g.livingDiorama = livingDiorama;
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
      g.enterFilmSet = (preset) => {
        if (vehicle.driving || passengerActive.current || !body) return false;
        const returnDoor = interiors.streetExit() ?? { x: body.position().x, z: body.position().z };
        if (interiors.inside) interiors.exit();
        const def: EnterableDef = {
          id: `filmset:${preset.id}`,
          name: preset.name,
          role: preset.role,
          layout: preset.layout,
          door: { x: returnDoor.x, y: 0, z: returnDoor.z },
          size: { w: preset.w, d: preset.d, h: preset.h },
        };
        const spawn = interiors.enterDefinition(def);
        if (!spawn) return false;
        moveIntoInterior(spawn);
        setHud((h) => ({ ...h, toast: `🎬 已进入室内片场【${preset.name}】· 走到门口按 E 返回街头` }));
        return true;
      };
      g.resetVehicleDamage = () => {
        vehicleDamage.resetVehicle(vehicle.carGroup);
      };
      let recentMeleeHits = 0;
      let recentMeleeResetAt = 0;
      g.hijackNearestCar = (pos) => {
        if (vehicle.driving || interiors.inside || passengerActive.current || !body) return null;
        // Allow GTA-style hijacking of nearby police cruisers & 110 patrol cars too!
        const stolenPolice = cityLaw.hijackNearestPoliceUnit?.(pos, 6.8);
        if (stolenPolice) {
          vehicleDamage.resetVehicle(vehicle.carGroup);
          const ok = vehicle.boardAtPose(stolenPolice.x, stolenPolice.z, stolenPolice.heading, stolenPolice.rideTypeName);
          if (!ok) return null;
          npcs.triggerCombatPanic({ x: stolenPolice.x, z: stolenPolice.z }, 24, false);
          return { label: stolenPolice.label };
        }
        const stolen = traffic.hijackNearestVehicle(pos, 6.2);
        if (stolen) {
          vehicleDamage.resetVehicle(vehicle.carGroup);
          const ok = vehicle.boardAtPose(stolen.x, stolen.z, stolen.heading, stolen.rideTypeName);
          if (!ok) return null;
          npcs.triggerCombatPanic({ x: stolen.x, z: stolen.z }, 20, false);
          cityLaw.reportOffense(1, "街头抢劫NPC车辆", { x: stolen.x, z: stolen.z });
          return { label: stolen.label };
        }
        const scooter = npcs.hijackCourierScooter(pos, 5.2);
        if (scooter) {
          vehicleDamage.resetVehicle(vehicle.carGroup);
          const ok = vehicle.boardAtPose(scooter.x, scooter.z, scooter.heading, "电动车");
          if (!ok) return null;
          npcs.triggerCombatPanic({ x: scooter.x, z: scooter.z }, 16, false);
          cityLaw.reportOffense(1, "当街抢夺外卖骑手电动车", { x: scooter.x, z: scooter.z });
          return { label: `${scooter.riderName}的外卖电动车` };
        }
        return null;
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
      const gbaLandmarks = createGbaLandmarks(scene, scene2.groundHeightAt, w);
      landmarkMeshSource = gbaLandmarks;
      let landmarkColliderRetryAt = 0;
      const proBlocksLayer = gbaProBlocks = createGbaProBlocksLayer(scene);
      let proExcludedRev = -1;
      removeCustomGlbRef.current = (id) => {
        gbaLandmarks.removeCustomGlb(id);
        void deleteCustomGlbRecord(id);
        setSavedCustomGlbs((prev) => prev.filter((item) => item.id !== id));
      };
      // Auto-restore all user-imported custom 1:1 GLBs saved in IndexedDB!
      void loadAllCustomGlbRecords().then(async (records) => {
        if (records.length === 0) return;
        setSavedCustomGlbs(
          records.map(({ data: _d, ...meta }) => meta).sort((a, b) => b.createdAt - a.createdAt),
        );
        for (const rec of records) {
          const blobUrl = URL.createObjectURL(new Blob([rec.data], { type: "model/gltf-binary" }));
          await gbaLandmarks.placeCustomGlb(blobUrl, rec.name, rec.x, rec.z, rec.heightM, rec.id);
        }
      });
      importCustomGlbRef.current = async (file, heightM) => {
        const p = body?.position() ?? { x: fullDetailFocus.x, z: fullDetailFocus.z };
        const dir = new THREE.Vector3();
        scene2.camera.getWorldDirection(dir);
        const horiz = Math.hypot(dir.x, dir.z) || 1;
        const tx = Number((p.x + (dir.x / horiz) * 38).toFixed(1));
        const tz = Number((p.z + (dir.z / horiz) * 38).toFixed(1));
        const buf = await file.arrayBuffer();
        const id = `glb-${Date.now()}`;
        const cleanName = file.name.replace(/\.(glb|gltf)$/i, "");
        const blobUrl = URL.createObjectURL(new Blob([buf], { type: "model/gltf-binary" }));
        const ok = await gbaLandmarks.placeCustomGlb(blobUrl, cleanName, tx, tz, heightM, id);
        if (ok) {
          const meta: SavedCustomGlbMeta = {
            id,
            name: cleanName,
            region: regionId,
            x: tx,
            z: tz,
            heightM,
            sizeBytes: buf.byteLength,
            createdAt: Date.now(),
          };
          await saveCustomGlbRecord({ ...meta, data: buf });
          setSavedCustomGlbs((prev) => [meta, ...prev]);
          setHud((h) => ({ ...h, toast: `✅ 已永久导入「${cleanName}」（高 ${heightM}m，刷新不会丢失）` }));
        } else {
          setHud((h) => ({ ...h, toast: `⚠️ 模型「${file.name}」解析失败，请确认是有效的 GLB 文件` }));
        }
        return ok;
      };
      if (shenzhenCityModule && shenzhenDetail) {
        shenzhen = shenzhenCityModule.createShenzhenCity(scene, shenzhenDetail, scene2.warmTextures);
        shenzhen.setDetailedAreas(detailAreasFor([city]));
      }
      const pets = createPets(scene, roadNav ?? nav, anchors.plaza, initialSave.petBonds);
      g.pets = pets;
      const birds = createStreetBirds(scene, roadNav ?? nav, anchors.plaza);
      waterfowl = createWaterfowl(scene, city.greenAreas ?? [], city.waterways ?? [], city.roads ?? [], {
        hasWaterArea: (id) => baseAreaIds.has(id) || (streamedGroundCover?.hasWaterArea(id) ?? false),
        groundHeightAt: scene2.groundHeightAt,
      });
      const insects = createParkInsects(scene, city.greenAreas ?? []);
      zoo = createZoo(scene, scene2.groundHeightAt, city.greenAreas ?? []);
      const tidewaterMeadow = createTidewaterMeadow(scene, scene2.groundHeightAt);
      let cachedRawStreetBuildings: SliceCity["buildings"] | null = null;
      let cachedFilteredStreetBuildings: SliceCity["buildings"] = [];
      let cachedPunchIds = punchedBuildingIds;
      const streetBuildings = () => {
        const raw = initialParkingCity?.buildings ?? renderCity.buildings;
        if (raw !== cachedRawStreetBuildings || cachedPunchIds !== punchedBuildingIds) {
          cachedPunchIds = punchedBuildingIds;
          cachedRawStreetBuildings = raw;
          cachedFilteredStreetBuildings = raw.filter(hasActiveBuildingCollision);
        }
        return cachedFilteredStreetBuildings;
      };
      isInsideBuildingFn = (x: number, z: number, pad: number) =>
        Boolean(buildingAt(streetBuildings(), { x, y: 1.0, z }, pad));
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
      let shorelineCheckAt = 0;
      let lastDryDrivePosition: { x: number; z: number; heading: number } | null = null;
      const vehicle = createVehicleController({
        scene,
        createVehicle: (x, z, h, spec: VehicleSpec) => createVehicle(w, x, z, h, spec),
        warmObject: (object, ready) => scene2.warmObject(object, ready, true),
        spawn: isInsideTicketBooth(anchors.carSpawn.x, anchors.carSpawn.z, 2.8)
          ? { ...anchors.carSpawn, x: anchors.carSpawn.x + 12, z: anchors.carSpawn.z + 14 }
          : anchors.carSpawn,
        getPlayerPos: () => body?.position() ?? { x: 0, y: 0, z: 0 },
        getTimeOfDay: () => scene2.getTimeOfDay(),
        groundHeightAt: terrainHeightAt,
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
            if (isInsideTicketBooth(candidate.x, candidate.z, Math.max(spec.length, spec.width) * 0.65)) return null;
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
          // Relaxed tight-street curb fallback (HK / Macau / narrow alleys): stay within KeyF boarding range (3.1–4.2m)
          // while strictly avoiding coastal water, building footprints, and player overlap.
          const relaxedSpot = (candidate: { x: number; z: number; heading: number }) => {
            if (isCoastalWater(coastData, candidate.x, candidate.z)) return null;
            if (isInsideTicketBooth(candidate.x, candidate.z, Math.max(spec.length, spec.width) * 0.55)) return null;
            const dx = position.x - candidate.x, dz = position.z - candidate.z;
            const cos = Math.cos(candidate.heading), sin = Math.sin(candidate.heading);
            const intersectsPlayer = Math.abs(dx * cos + dz * sin) < spec.length / 2 + 0.45
              && Math.abs(-dx * sin + dz * cos) < spec.width / 2 + 0.45;
            if (intersectsPlayer) return null;
            const floorY = scene2.groundHeightAt(candidate.x, candidate.z);
            if (buildingAt(streetBuildings(), { x: candidate.x, y: floorY + 0.07, z: candidate.z }, Math.max(spec.width * 0.42, 0.35))) return null;
            return { ...candidate, floorY };
          };
          for (const radius of [3.2, 4.1]) {
            for (const angle of [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2, (3 * Math.PI) / 4, -(3 * Math.PI) / 4, Math.PI]) {
              const direction = yaw + angle;
              const site = relaxedSpot({
                x: position.x - Math.sin(direction) * radius,
                z: position.z - Math.cos(direction) * radius,
                heading: Math.atan2(-Math.cos(direction), -Math.sin(direction)),
              });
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
        getAutopilotRoute: () => guidePathRef.current,
        getAutopilotDestination: () => waypointRef.current ? { x: waypointRef.current.x, z: waypointRef.current.z } : null,
        getAutopilotTraffic: (pos, heading) => traffic.getAutopilotPerception(pos, heading),
        isWater: (x, z) => {
          // Fast-path: check O(1) coastal polygon & local waterways FIRST; only scan motor roads
          // as a culvert/bridge override if the point actually lies inside water (avoids scanning
          // thousands of roads on every dry-land driving frame!).
          let inWater = Boolean(coastData && isCoastalWater(coastData, x, z));
          if (!inWater) {
            const waterways = renderCity.waterways ?? [];
            for (let wi = 0; wi < waterways.length; wi++) {
              const pts = waterways[wi]!.points;
              if (!pts || pts.length < 2) continue;
              const halfW = Math.max(2.6, (waterways[wi]!.widthM ?? 6) * 0.5);
              const hwSq = halfW * halfW;
              for (let i = 0; i < pts.length - 1; i++) {
                const ax = pts[i]![0], az = pts[i]![1];
                const bx = pts[i + 1]![0], bz = pts[i + 1]![1];
                if (x < Math.min(ax, bx) - halfW || x > Math.max(ax, bx) + halfW ||
                    z < Math.min(az, bz) - halfW || z > Math.max(az, bz) + halfW) continue;
                const dx = bx - ax, dz = bz - az;
                const lenSq = dx * dx + dz * dz;
                const t = lenSq > 1e-4 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lenSq)) : 0;
                const px = ax + dx * t, pz = az + dz * t;
                if ((x - px) * (x - px) + (z - pz) * (z - pz) <= hwSq) {
                  inWater = true;
                  break;
                }
              }
              if (inWater) break;
            }
          }
          if (!inWater) return false;
          // Never treat mapped dry coastal plazas/piers/parks/parking/aprons as impassable water
          for (const area of renderCity.greenAreas ?? []) {
            if (!/pedestrian_area|parking|plaza|pier|apron|park|garden|pitch|marina/i.test(area.kind)) continue;
            if (area.footprint.length >= 3 && ringContains(area.footprint, x, z)) return false;
          }
          // Never treat an active mapped asphalt motor road as impassable water (guards against coarse coastal polygons / culverts)
          // Fast-reject roads far from (x, z) so coastal police lookahead probes stay O(1) (<0.02ms) instead of scanning every road in the city!
          for (let ri = 0; ri < renderCity.roads.length; ri++) {
            const r = renderCity.roads[ri]!;
            if ((r.layer ?? 0) !== 0 || /footway|pedestrian|path|steps|cycleway/.test(r.kind)) continue;
            const pts = r.points;
            if (pts.length < 2) continue;
            const p0 = pts[0]!;
            const pLast = pts[pts.length - 1]!;
            if (Math.abs(p0[0] - x) > 900 && Math.abs(pLast[0] - x) > 900) continue;
            if (Math.abs(p0[1] - z) > 900 && Math.abs(pLast[1] - z) > 900) continue;
            const rw = Math.max(4.5, (r.widthM ?? 8) * 0.5) + 2.2;
            const rwSq = rw * rw;
            for (let i = 1; i < pts.length; i++) {
              const ax = pts[i - 1]![0], az = pts[i - 1]![1];
              const bx = pts[i]![0], bz = pts[i]![1];
              if (x < Math.min(ax, bx) - rw || x > Math.max(ax, bx) + rw ||
                  z < Math.min(az, bz) - rw || z > Math.max(az, bz) + rw) continue;
              const dx = bx - ax, dz = bz - az;
              const l2 = dx * dx + dz * dz;
              const t = l2 > 1e-6 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
              const ddx = x - (ax + dx * t), ddz = z - (az + dz * t);
              if (ddx * ddx + ddz * ddz <= rwSq) return false;
            }
          }
          return true;
        },
        isBlocked: (x, z, radius = 1.6) => {
          if (isInsideTicketBooth(x, z, radius)) return true;
          if (constructionZones.isBlocked(x, z, radius)) return true;
          if (elevatedRoads.isPierBlocked(x, z, Math.min(radius, 0.95))) return true;
          if (amenities.isPoleBlocked(x, z, Math.min(radius, 0.72))) return true;
          if (streetMicroEcology.isPoleBlocked(x, z, Math.min(radius, 0.72))) return true;
          const r = Math.max(0.6, radius);
          const idx = getSpatialIndex();
          const gx0 = Math.floor((x - r) / SPATIAL_CELL), gx1 = Math.floor((x + r) / SPATIAL_CELL);
          const gz0 = Math.floor((z - r) / SPATIAL_CELL), gz1 = Math.floor((z + r) / SPATIAL_CELL);
          const pts: ReadonlyArray<[number, number]> = [
            [x, z],
            [x + r, z],
            [x - r, z],
            [x, z + r],
            [x, z - r],
          ];
          for (let gx = gx0; gx <= gx1; gx++) {
            for (let gz = gz0; gz <= gz1; gz++) {
              const bList = idx.buildings.get(`${gx},${gz}`);
              if (!bList) continue;
              for (let bi = 0; bi < bList.length; bi++) {
                const b = bList[bi]!;
                if (x < b.minX - r || x > b.maxX + r || z < b.minZ - r || z > b.maxZ + r) continue;
                const fp = b.fp;
                // Exact 5-point polygon containment (buffer radius around bumper + zero concave-courtyard false positives!)
                for (let pi = 0; pi < pts.length; pi++) {
                  const [px, pz] = pts[pi]!;
                  let inside = false;
                  for (let i = 0, j = fp.length - 1; i < fp.length; j = i++) {
                    const xi = fp[i]![0], zi = fp[i]![1];
                    const xj = fp[j]![0], zj = fp[j]![1];
                    if (((zi > pz) !== (zj > pz)) && (px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-9) + xi)) inside = !inside;
                  }
                  if (inside) return true;
                }
              }
            }
          }
          return false;
        },
        getAutopilotObstacles: (pos, radius) => {
          const out: Array<{ x: number; z: number; radius: number; kind: "pedestrian" | "sign" | "pole" | "building" }> = [];
          const rSq = radius * radius;
          const idx = getSpatialIndex();
          const gx0 = Math.floor((pos.x - radius) / SPATIAL_CELL), gx1 = Math.floor((pos.x + radius) / SPATIAL_CELL);
          const gz0 = Math.floor((pos.z - radius) / SPATIAL_CELL), gz1 = Math.floor((pos.z + radius) / SPATIAL_CELL);
          for (let gx = gx0; gx <= gx1; gx++) {
            for (let gz = gz0; gz <= gz1; gz++) {
              const fList = idx.fixtures.get(`${gx},${gz}`);
              if (!fList) continue;
              for (let i = 0; i < fList.length; i++) {
                const f = fList[i]!;
                const dx = f.x - pos.x;
                const dz = f.z - pos.z;
                if (dx * dx + dz * dz > rSq) continue;
                out.push(f);
              }
            }
          }
          // Active elevated-road & pedestrian-overpass concrete piers (zero-allocation scan)
          elevatedRoads.forEachActivePier((px, pz) => {
            const dx = px - pos.x;
            const dz = pz - pos.z;
            if (dx * dx + dz * dz <= rSq) {
              out.push({ x: px, z: pz, radius: 0.95, kind: "pole" });
            }
          });
          // Active streamed street lamps & intersection traffic/pedestrian poles (zero-allocation scan)
          amenities.forEachActivePole((px, pz, pr) => {
            const dx = px - pos.x;
            const dz = pz - pos.z;
            if (dx * dx + dz * dz <= rSq) {
              out.push({ x: px, z: pz, radius: pr + 0.25, kind: "pole" });
            }
          });
          streetMicroEcology.forEachActivePole((px, pz, pr) => {
            const dx = px - pos.x;
            const dz = pz - pos.z;
            if (dx * dx + dz * dz <= rSq) {
              out.push({ x: px, z: pz, radius: pr + 0.25, kind: "pole" });
            }
          });
          // Zero-allocation iteration over active construction enclosures ("深圳地铁 · 市政修路施工")
          constructionZones.forEachActiveSite((sx, sz, halfW, halfL) => {
            const siteR = Math.min(5.5, Math.max(halfW, halfL) + 0.35);
            const dx = sx - pos.x;
            const dz = sz - pos.z;
            if (dx * dx + dz * dz <= (radius + siteR) * (radius + siteR)) {
              out.push({ x: sx, z: sz, radius: siteR, kind: "building" });
            }
          });
          for (const ped of npcs.pedestrianPositions()) {
            const dx = ped.x - pos.x;
            const dz = ped.z - pos.z;
            if (dx * dx + dz * dz <= rSq) {
              out.push({ x: ped.x, z: ped.z, radius: 0.6, kind: "pedestrian" });
            }
          }
          return out;
        },
        getNearbyRoads: () => renderCity.roads,
        getElevatedDeckCenter: (x, z, floorY) => elevatedRoads.nearestDeckCenter(x, z, floorY),
        getDeckHeightAt: (x, z, floorY) => elevatedRoads.deckHeightAt(x, z, floorY),
        onAutopilotArrive: () => {
          setHud((h) => ({ ...h, autopilot: false, toast: "🤖 L4 智驾领航已平稳抵达目的地 · 自动驻车完成" }));
        },
        onHorn: (pos) => {
          worldBus.emit({ type: "vehicle_honk", pos: { x: pos.x, y: 0, z: pos.z }, radius: 14, severity: 0.35 });
          setHud((h) => ({ ...h, toast: "📯 嘀嘀！鸣笛示意前方行人车辆让行" }));
        },
        onEnter: (riderMounted) => {
          lastDryDrivePosition = null;
          shorelineCheckAt = 0;
          changeContinuousForward(false);
          if (!riderMounted) character?.setActorVisible(false);
          else actor?.setState("sit");
          if (vehicle.vehicleName.startsWith("RoboTaxi")) {
            vehicle.setAutopilot(true);
            setHud((h) => ({ ...h, autopilot: true, toast: "🤖 已进入 RoboTaxi 无人驾驶舱 · L4 全自动驾驶 (FSD) 已激活（按 P 或方向键随时接管）" }));
          }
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
      const departPassenger = async (kind: TripKind, stops: TripStop[], fare: number, arrive?: () => void, busPath?: [number, number][], directPlanner = false) => {
        const fromAirportHall = kind === "plane" && interiors.airportBoardingStatus()?.stage === "aboard";
        const fromMetroHall = kind === "metro" && interiors.current?.transit === "metro";
        if (booking || passenger || vehicle.driving || (!directPlanner && kind === "plane" && !fromAirportHall) ||
          (!directPlanner && interiors.inside && !fromAirportHall && !fromMetroHall) || stops.length < 2) return false;
        const needsPlatform = !directPlanner && kind === "metro" && metroAccess !== null;
        const atFerryDock = () => {
          const p = body?.position();
          return hubs.ferry && p && Math.hypot(p.x - stops[0]!.x, p.z - stops[0]!.z) < 25;
        };
        if (!directPlanner && kind === "ferry" && !atFerryDock()) return false;
        const onDeparturePlatform = () => body && interiors.current?.station === stationName(stops[0]!.name, metroAccess) &&
          interiors.metroGateOpen && interiors.metroZone(body.position()) === "platform";
        if (needsPlatform && !onDeparturePlatform()) return false;
        const destination = !directPlanner && kind === "plane" && flightHome ? flightHome : stops.at(-1)!;
        const preferredLine = !directPlanner && regionId !== "sz" && kind === "metro" ? interiors.current?.metroLine : undefined;
        const railPlan = kind === "metro" && metroAccess ? metroTrackPlan(metroAccess, stops, preferredLine) : null;
        if (preferredLine && !railPlan?.matchedLine) return false;
        const ferryPath = !directPlanner && kind === "ferry" && hubs.ferry ? ferryPathFrom(hubs.ferry, nearestFerryDock(hubs.ferry, stops[0]!.x, stops[0]!.z)) : null;
        let path = busPath ?? railPlan?.path ?? ferryPath ?? (kind === "taxi" ? taxiPath(renderCity.roads, stops[0]!, destination) : stops.map(({ x, z }): [number, number] => [x, z]));
        if (path.length < 2 && directPlanner) {
          path = stops.map(({ x, z }): [number, number] => [x, z]);
        }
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
          if (!directPlanner && kind === "metro" && metroAccess) {
            const name = stationName(destination.name, metroAccess);
            metroArrival = metroEntrances.forStation(name, destination.x, destination.z, railPlan?.toLine, destinationCity ?? undefined);
            if (!metroArrival) {
              setHud((h) => ({ ...h, toast: `${destination.name}的出站位置暂不可用，请重试或选择邻站` }));
              return false;
            }
          } else {
            landing = findPassengerLanding(destination, destinationCity ?? renderCity, false) ?? (directPlanner ? { x: destination.x, z: destination.z } : undefined);
            if (!landing) {
              setHud((h) => ({ ...h, toast: `${destination.name}附近暂时找不到可步行的下客点` }));
              return false;
            }
          }
          const isHsrTrip = kind === "metro" && (
            Math.hypot(destination.x - stops[0]!.x, destination.z - stops[0]!.z) > 4200 ||
            /北站|南站|东站|西站|高铁|城际|西九龙|机场|广州|珠海|佛山|东莞|惠州|中山|江门|肇庆/.test(`${stops[0]!.name}${destination.name}`)
          );
          const model = await preparePassengerModel(kind, isHsrTrip);
          const stillAtGate = interiors.airportBoardingStatus()?.stage === "aboard";
          const stillInMetro = interiors.current?.transit === "metro";
          if (!model || cancelled || vehicle.driving || (!directPlanner && kind === "plane" && !stillAtGate) ||
            (needsPlatform && !onDeparturePlatform()) ||
            (!directPlanner && kind === "ferry" && !atFerryDock()) ||
            (!directPlanner && interiors.inside && !(kind === "plane" && stillAtGate) && !(kind === "metro" && stillInMetro)) ||
            !ledger.debit(fare)) return false;
          if (interiors.inside) {
            const exit = interiors.exit();
            if (exit) respawnPlayer(exit.x, exit.z);
            if (kind === "plane") interiors.resetAirport();
          }
          const altitudes = railPlan?.altitudes ?? (kind === "plane" ? stops.map((stop) => stop.altitude ?? 0) : undefined);
          const stationNames = kind === "metro" ? [stops[0]!.name, destination.name] as const : undefined;
          const ride = createPassengerTrip({ kind, scene, path, model, altitudes, stationNames, startAboard: needsPlatform || directPlanner, peopleRig: altRig });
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
      g.startTransitRide = async (kind, stops, fare, arrive) => {
        if (vehicle.driving) {
          vehicle.setAutopilot(false);
          vehicle.exit();
        }
        return departPassenger(kind, stops, fare, arrive, undefined, true);
      };
      g.skipPassenger = finishPassenger;
      const isPointInDeepWater = (x: number, z: number): boolean => {
        // An active mapped motor road is ALWAYS dry drivable asphalt, even if a coarse shoreline polygon clips its edge
        for (let ri = 0; ri < renderCity.roads.length; ri++) {
          const r = renderCity.roads[ri]!;
          if ((r.layer ?? 0) !== 0 || /footway|pedestrian|path|steps|cycleway/.test(r.kind)) continue;
          const pts = r.points;
          const rw = Math.max(4.5, (r.widthM ?? 8) * 0.5) + 2.2;
          const rwSq = rw * rw;
          for (let i = 1; i < pts.length; i++) {
            const ax = pts[i - 1]![0], az = pts[i - 1]![1];
            const bx = pts[i]![0], bz = pts[i]![1];
            const dx = bx - ax, dz = bz - az;
            const l2 = dx * dx + dz * dz;
            const t = l2 > 1e-6 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
            const ddx = x - (ax + dx * t), ddz = z - (az + dz * t);
            if (ddx * ddx + ddz * ddz <= rwSq) return false;
          }
        }
        if (coastData && isCoastalWater(coastData, x, z)) return true;
        const areas = renderCity.greenAreas;
        if (areas && areas.length > 0) {
          for (let i = 0; i < areas.length; i++) {
            const area = areas[i]!;
            if (!/^(water|aquaculture)$/.test(area.kind)) continue;
            if (footprintBoundsDistance(area.footprint, x, z) > 2) continue;
            // Ignore shallow ornamental park ponds, reflection pools, and small puddles (< 5,000 m² or < 36 m wide)
            let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
            for (const pt of area.footprint) {
              if (pt[0] < minX) minX = pt[0];
              if (pt[0] > maxX) maxX = pt[0];
              if (pt[1] < minZ) minZ = pt[1];
              if (pt[1] > maxZ) maxZ = pt[1];
            }
            const spanX = maxX - minX, spanZ = maxZ - minZ;
            if (Math.min(spanX, spanZ) < 36 || spanX * spanZ < 5000) continue;
            if (ringContains(area.footprint, x, z) && !area.holes?.some((hole) => ringContains(hole, x, z))) {
              return true;
            }
          }
        }
        const waterways = renderCity.waterways;
        if (waterways && waterways.length > 0) {
          for (let i = 0; i < waterways.length; i++) {
            const ww = waterways[i]!;
            if (!/^(river|canal|tidal_channel)$/.test(ww.kind) || ww.points.length < 2) continue;
            // Only block deep wide rivers/channels (>= 18m wide); shallow park streams & ditches can be forded
            if ((ww.widthM ?? 10) < 18) continue;
            const halfW = (ww.widthM ?? 18) * 0.45;
            const halfW2 = halfW * halfW;
            for (let j = 0; j + 1 < ww.points.length; j++) {
              const a = ww.points[j]!;
              const b = ww.points[j + 1]!;
              const vx = b[0] - a[0];
              const vz = b[1] - a[1];
              const len2 = vx * vx + vz * vz;
              if (len2 < 0.01) continue;
              const t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (z - a[1]) * vz) / len2));
              const dx = x - (a[0] + vx * t);
              const dz = z - (a[1] + vz * t);
              if (dx * dx + dz * dz <= halfW2) return true;
            }
          }
        }
        return false;
      };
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
      remoteCrowd = createRemoteCrowdManager(scene, altRig, scene2.renderer, npcRigs);
      crowdSimToggleRef.current = (count: number, allDriving = false) => {
        const p = vehicle.driving ? vehicle.body.position() : body?.position();
        const center = { x: p?.x ?? anchors.playerSpawn.x, z: p?.z ?? anchors.playerSpawn.z };
        remoteCrowd?.setSimulatedCount(count, center, allDriving);
        setCrowdSimCount(count);
        setCrowdSimAllCars(allDriving);
        setHud((h) => ({
          ...h,
          toast: count > 0
            ? (allDriving
              ? `🏎️ 已开启 ${count} 辆车全员同屏飙车 GPU 合批压测（仅 1 次 DrawCall）`
              : `🚀 已开启 ${count} 人同屏 GPU 合批压测（近景骨骼 + GPU 顶点动画 InstancedMesh）`)
            : "👥 已关闭多人压测模拟",
        }));
      };
      let presenceConsecutiveErrors = 0;
      let presenceNextAt = 0;
      const heartbeatPresence = async () => {
        if (presenceInFlight || cancelled || !body) return;
        const now = performance.now();
        if (now < presenceNextAt) return;
        presenceInFlight = true;
        const pose = interiors.streetExit() ?? (vehicle.driving ? vehicle.body.position() : body.position());
        try {
          if (!multiplayerReady) {
            const rejoined = await api.world2Join({
              playerId: playerIdentity.playerId,
              name: playerIdentity.name,
              emoji: "🧑",
              color: 0x3b82f6,
              region: regionId,
            });
            if (!rejoined.ok) throw new Error(rejoined.error ?? "rejoin failed");
            multiplayerReady = true;
          }
          const result = await api.world2Heartbeat({
            playerId: playerIdentity.playerId,
            region: regionId,
            x: pose.x,
            z: pose.z,
            yaw: vehicle.driving ? vehicle.body.heading() : actor?.group.rotation.y ?? scene2.getCameraYaw(),
            vehicle: vehicle.driving ? vehicle.vehicleName : null,
          });
          if (!result.ok) throw new Error(result.error ?? "heartbeat rejected");
          presenceConsecutiveErrors = 0;
          remoteCrowd?.syncPeers(result.players);
          const total = remoteCrowd?.stats().totalPeers ?? result.players.length;
          setHud((h) => h.nearbyPlayers === total ? h : { ...h, nearbyPlayers: total });
          // Adaptive ~8 Hz (120 ms) sync when peers are nearby; 1000 ms idle cadence when solo
          presenceNextAt = performance.now() + (total > 0 ? 120 : 1000);
        } catch (error) {
          presenceConsecutiveErrors++;
          if (presenceConsecutiveErrors >= 3) multiplayerReady = false;
          const backoffMs = Math.min(12_000, 1_000 * Math.pow(2, Math.min(4, presenceConsecutiveErrors - 1)));
          presenceNextAt = performance.now() + backoffMs;
          console.warn(`[world2] 玩家位置同步失败，将在 ${Math.round(backoffMs / 1000)}s 后自动重连`, error);
        } finally {
          presenceInFlight = false;
        }
      };
      presenceTimer = window.setInterval(() => { void heartbeatPresence(); }, 100);
      void heartbeatPresence();

      let sceneHour = initialSave.timeOfDay ?? 16.5;
      let rainActive = false;
      let timeLapseEnabled = false;
      const toggleMap = () => {
        if (!interiors.inside) setCameraMode(cameraMode === "street" ? "map" : "street");
      };
      const setSceneHour = (hour: number, silent = false) => {
        sceneHour = ((hour % 24) + 24) % 24;
        scene2.setTimeOfDay(sceneHour);
        setNightView(sceneHour >= 18 || sceneHour < 6);
        setSoundWorld({ playerFootsteps: true, scene: rainActive ? "rain" : sceneHour >= 18 || sceneHour < 6 ? "night" : "day", minute: Math.round(sceneHour * 60), day: legacyDayNumber(), month: 11, place: "street", travel: "still", storm: rainActive, karaoke: false });
        if (!silent) {
          setHud((h) => ({ ...h, toast: sceneHour >= 18 || sceneHour < 6 ? "夜幕降临 · 商铺灯光亮起" : "白昼 · 城市恢复日光" }));
        }
      };
      const toggleDay = () => {
        setLiveSyncEnabled(false);
        setSceneHour(sceneHour < 18 ? 21 : 12);
      };
      timePresetRef.current = (h) => {
        setLiveSyncEnabled(false);
        setSceneHour(h);
      };
      setHourSilentRef.current = (h) => setSceneHour(h, true);
      realTimeRef.current = () => {
        setLiveSyncEnabled(true);
        setSceneHour(getBeijingHourNow(), true);
        void fetchGbaLiveWeather(regionId, true).then((w) => {
          if (w) {
            setLiveWeather(w);
            applyRainState(w.isRaining, true);
            setHud((h) => ({ ...h, toast: `已开启实况同步 · 北京时间 + ${GBA_REGION_NAMES[regionId]} ${w.label} ${w.tempC}°C` }));
          } else {
            setHud((h) => ({ ...h, toast: "已开启实况同步 · 天色同步至北京时间" }));
          }
        });
      };
      timeLapseRef.current = () => {
        timeLapseEnabled = !timeLapseEnabled;
        if (timeLapseEnabled) setLiveSyncEnabled(false);
        scene2.setTimeScale(timeLapseEnabled ? 144 : 1);
        setTimeLapseView(timeLapseEnabled);
        setHud((h) => ({ ...h, toast: timeLapseEnabled ? "延时摄影开启 · 一昼夜约 30 秒" : "延时摄影关闭 · 恢复正常昼夜速度" }));
      };
      const applyRainState = (nextRain: boolean, silent = false) => {
        rainActive = nextRain;
        scene2.setRain(rainActive);
        market?.setRain(rainActive);
        setRainView(rainActive);
        setSoundWorld({ playerFootsteps: true, scene: rainActive ? "rain" : sceneHour >= 18 || sceneHour < 6 ? "night" : "day", minute: Math.round(sceneHour * 60), day: 1, month: 11, place: "street", travel: "still", storm: rainActive, karaoke: false });
        if (!silent) {
          setHud((h) => ({ ...h, toast: rainActive ? "手动天气 · 开始下雨" : "手动天气 · 雨停放晴" }));
        }
      };
      setRainDirectRef.current = applyRainState;
      const toggleWeather = () => {
        if (liveSyncRef.current) {
          setLiveSyncEnabled(false);
          applyRainState(!rainActive, false);
        } else if (rainActive) {
          applyRainState(false, false);
        } else {
          realTimeRef.current();
        }
      };
      if (liveSyncRef.current) {
        setSceneHour(getBeijingHourNow(), true);
      }
      mapToggleRef.current = toggleMap;
      dayToggleRef.current = toggleDay;
      weatherToggleRef.current = toggleWeather;
      setNightView(sceneHour >= 18);
      const HOSPITAL_BY_REGION: Record<WorldRegionId, string> = {
        sz: "南山区人民医院急诊中心",
        hk: "玛丽医院急症室",
        hz: "惠州市中心人民医院",
        gz: "中山大学附属第一医院",
        dg: "东莞市人民医院",
        fs: "佛山市第一人民医院",
        zh: "珠海市人民医院",
        zs: "中山市人民医院",
        jm: "江门市中心医院",
        zq: "肇庆市第一人民医院",
        mo: "仁伯爵综合医院",
      };
      let wastedTimer: number | undefined;
      let bleedDecayTimer: number | undefined;
      const respawnAtHospital = () => {
        if (wastedTimer) {
          window.clearInterval(wastedTimer);
          wastedTimer = undefined;
        }
        if (vehicle.driving) vehicle.exit();
        if (interiors.inside) interiors.exit();
        wastedRef.current = false;
        playerHpRef.current = 100;
        setPlayerHp(100);
        setBleedFlash(0);
        setWastedState(null);
        const hospitalName = HOSPITAL_BY_REGION[regionId] ?? "湾区中心医院";
        const fee = Math.min(100, ledger.money);
        if (fee > 0) ledger.debit(fee);
        respawnPlayer(anchors.playerSpawn.x, anchors.playerSpawn.z);
        character?.setActorVisible(true);
        actor?.setState("idle");
        setHud((h) => ({
          ...h,
          money: ledger.money,
          toast: `🏥 已从【${hospitalName}】出院满血复活${fee > 0 ? ` · 急诊费 ¥${fee}` : ""}`,
        }));
      };
      respawnAtHospitalRef.current = respawnAtHospital;

      const applyPlayerDamage = (amount: number, reason: string) => {
        if (cancelled || wastedRef.current || amount <= 0) return;
        const nextHp = Math.max(0, Math.round(playerHpRef.current - amount));
        playerHpRef.current = nextHp;
        setPlayerHp(nextHp);
        setBleedFlash(1);
        if (bleedDecayTimer) window.clearTimeout(bleedDecayTimer);
        bleedDecayTimer = window.setTimeout(() => setBleedFlash(0), 650);
        if (body) urbanLife.spawnBloodBurst(body.position(), Math.min(1.5, amount / 22));
        if (nextHp <= 0) {
          wastedRef.current = true;
          playCombatSfx("wasted");
          const hospitalName = HOSPITAL_BY_REGION[regionId] ?? "湾区中心医院";
          let sec = 3;
          setWastedState({ countdown: sec, hospital: hospitalName });
          if (wastedTimer) window.clearInterval(wastedTimer);
          wastedTimer = window.setInterval(() => {
            sec -= 1;
            if (sec <= 0) {
              respawnAtHospital();
            } else {
              setWastedState({ countdown: sec, hospital: hospitalName });
            }
          }, 1000);
        } else {
          playCombatSfx("hurt");
          setHud((h) => ({ ...h, toast: `🩸 ${reason} (-${Math.round(amount)} HP · 剩余 ${nextHp})` }));
        }
      };
      applyPlayerDamageRef.current = applyPlayerDamage;

      const weaponPostureFor = (id: GbaWeaponId): "none" | "pistol" | "rifle" | "minigun" | "rpg" | "melee" | "cuffed" => {
        if (cityLaw.snapshot().cuffsLocked || actor?.group.getObjectByName("player-arrest-cuffs")) return "cuffed";
        if (id === "pistol_9mm" || id === "taser_gun") return "pistol";
        if (id === "minigun_m134") return "minigun";
        if (id === "rpg_7") return "rpg";
        if (id === "smg_mp5" || id === "shotgun_m870") return "rifle";
        if (id === "wing_chun") return "none";
        return "melee";
      };

      let isAimingLocal = false;
      let isFireHeldLocal = false;

      const triggerPlayerAttack = (heavy = false) => {
        if (cancelled || wastedRef.current || interiors.inside || !body || cityLaw.snapshot().cuffsLocked) return;
        const curWeapon = urbanLife.getEquippedWeapon();
        const isGunAction = curWeapon.category === "firearm" || curWeapon.id === "taser_gun";
        // GTA 6 / PUBG any-stance shooting: allow firing firearms while standing, walking,
        // sprinting, jumping, AND drive-by shooting from vehicles!
        if (vehicle.driving && !isGunAction) return;
        const playerPos = vehicle.driving
          ? { x: vehicle.body.position().x, y: vehicle.body.position().y + 0.35, z: vehicle.body.position().z }
          : body.position();
        const camYaw = scene2.getCameraYaw();
        const adsActive = isAimingLocal || aiming;
        // When hip-firing (no ADS aim), fire along the character's current facing instead of
        // abruptly spinning the character to an unexpected camera angle; when ADS aiming,
        // align cleanly to the screen crosshair and sync controller facing.
        const actorFacing = !vehicle.driving && !adsActive && actor
          ? actor.group.rotation.y
          : camYaw + Math.PI;
        const yaw = actorFacing - Math.PI;
        if (!vehicle.driving) {
          if (adsActive) {
            g.character?.syncFacing?.(actorFacing);
          }
          actor?.setWeaponPosture?.(weaponPostureFor(curWeapon.id), adsActive);
          // Trigger raised shooting/swinging posture BEFORE spawning muzzle flash so weapon-muzzle aligns
          actor?.triggerWeaponAction?.(isGunAction ? "fire" : "melee");
          actor?.update(0.001);
        }
        // Melee heavy attack lunges forward 1.2m into the target (Sleeping Dogs style)
        if (heavy && !isGunAction && !vehicle.driving) {
          const lx = -Math.sin(yaw);
          const lz = -Math.cos(yaw);
          body.move(lx, lz, 14.5);
        }
        const allTargets = [
          ...npcs.combatTargets(),
          ...(remoteCrowd?.combatTargets(terrainHeightAt) ?? []),
        ];
        const strike = urbanLife.triggerKungFuStrike(playerPos, yaw, allTargets, { aiming: isAimingLocal || aiming, heavy });
        const nowFireMs = performance.now();
        if (!strike.fired || strike.ammoState.ammo === 0 || strike.ammoState.reloading || nowFireMs - lastAmmoUiSyncRef.current > 140) {
          lastAmmoUiSyncRef.current = nowFireMs;
          setAmmoUi({ ammo: strike.ammoState.ammo, maxAmmo: strike.ammoState.maxAmmo, reloading: strike.ammoState.reloading });
        }
        if (!strike.fired) {
          if (strike.ammoState.reloading) playCombatSfx("reload");
          return;
        }
        // Zero-React-render CSS crosshair recoil pulse
        if (crosshairElRef.current) {
          const sc = strike.weapon.id === "shotgun_m870" ? 1.48 : 1.24;
          crosshairElRef.current.style.transform = `translate(-50%, -50%) scale(${sc})`;
          window.setTimeout(() => {
            if (crosshairElRef.current) crosshairElRef.current.style.transform = "translate(-50%, -50%) scale(1)";
          }, 95);
        }
        const isExplosive = strike.weapon.id === "rpg_7" || strike.weapon.id === "grenade_he";
        const isMinigun = strike.weapon.id === "minigun_m134";
        const isShotgun = strike.weapon.id === "shotgun_m870";
        if (isShotgun || isExplosive) playCombatSfx("shotgun");
        else if (strike.weapon.id === "smg_mp5" || isMinigun) playCombatSfx("smg");
        else if (strike.weapon.id === "pistol_9mm") playCombatSfx("pistol");
        else playCombatSfx("melee");

        // AAA directional camera shake & recoil pitch kick per weapon class
        if (isExplosive) scene2.addCameraShake?.(0.95, 0.052);
        else if (isShotgun) scene2.addCameraShake?.(0.58, 0.042);
        else if (isMinigun) scene2.addCameraShake?.(0.32, 0.014);
        else if (strike.weapon.category === "firearm") scene2.addCameraShake?.(0.24, 0.018);
        else scene2.addCameraShake?.(0.16, 0.008);

        const fwdX = -Math.sin(yaw);
        const fwdZ = -Math.cos(yaw);
        // GTA 6 Vehicle Damage: raycast against parked player car + police cruisers for real 3D bullet holes,
        // engine smoke/fire (<48 HP) and dramatic fireball explosion + 119 response at 0 HP!
        const candidateCars: THREE.Object3D[] = [
          ...(!vehicle.driving ? [vehicle.carGroup] : []),
          ...cityLaw.getVehicleRoots(),
        ];
        const rayOrigin = new THREE.Vector3(playerPos.x, playerPos.y + 0.52, playerPos.z);
        const rayDir = new THREE.Vector3(fwdX, -0.06, fwdZ).normalize();
        const carHit = vehicleDamage.hitScanVehicles(
          rayOrigin,
          rayDir,
          strike.weapon.reachM,
          strike.weapon.damage,
          candidateCars,
          isExplosive,
        );
        if (carHit.hit) {
          if (carHit.exploded && carHit.carCenter) {
            playCombatSfx("shotgun");
            worldBus.emit({ type: "explosion", pos: carHit.carCenter, radius: 46, severity: 1.0 });
            cityLaw.reportOffense(2, "街头引爆车辆 · 119消防与特警出动", carHit.carCenter);
            setHud((h) => ({ ...h, toast: "💥 车辆引擎起火爆燃！119 消防车与特警正紧急赶赴现场！" }));
          } else if (carHit.smoking) {
            worldBus.emit({ type: "vehicle_damage", pos: carHit.hitPoint ?? playerPos, radius: 16, severity: 0.7 });
            cityLaw.reportOffense(1, "枪击破坏车辆引发火情 · 110 出警", carHit.hitPoint ?? playerPos);
            setHud((h) => ({ ...h, toast: `🔥 车辆引擎冒烟起火（剩余耐久 ${carHit.hp}%），即将爆炸！` }));
          } else {
            worldBus.emit({ type: "vehicle_damage", pos: carHit.hitPoint ?? playerPos, radius: 14, severity: 0.45 });
            // Minor melee taps on a car don't summon armed police immediately; gunfire or repeated heavy damage does.
            if (isGunAction || carHit.hp <= 65) {
              cityLaw.reportOffense(1, isGunAction ? "当街枪击车辆 · 110 接警" : "持续暴力砸车 · 路人报警", carHit.hitPoint ?? playerPos);
            }
          }
        }
        // Allow fighting / knocking out police officers & disabling police cruisers (real HP + 12s escape head-start!)
        const resistTarget = strike.hitPoint ?? { x: playerPos.x + fwdX * 2.4, z: playerPos.z + fwdZ * 2.4 };
        const meleeReachPt = { x: playerPos.x + fwdX * 1.6, z: playerPos.z + fwdZ * 1.6 };
        const resist = cityLaw.resistArrest(resistTarget, strike.damage, meleeReachPt);
        if (resist.hit) {
          playCombatSfx("hit");
          setHud((h) => ({
            ...h,
            toast: resist.officerDefeated
              ? `💥 击倒追捕警员！120 正赶来救护 · 趁增援未到赶紧跑脱或按 F 抢警车逃离！（${"★".repeat(resist.newStars)}）`
              : resist.cruiserDisabled
                ? `🔥 击毁【${resist.targetLabel}】！119 消防出动 · 趁乱冲刺逃离追捕范围即可消星！（${"★".repeat(resist.newStars)}）`
                : `🎯 命中【${resist.targetLabel}】(-${strike.damage} HP · 剩余 ${resist.remainingHp} HP) · 通缉 ${"★".repeat(resist.newStars)}`,
          }));
        }
        // Broadcast gunfire/melee stimulus on the World Event Bus so nearby NPCs panic & react
        worldBus.emit({
          type: strike.weapon.category === "firearm" ? "gunshot" : "melee_hit",
          pos: playerPos,
          radius: isExplosive ? 46 : isMinigun ? 34 : strike.weapon.category === "firearm" ? 26 : 12,
          severity: isExplosive ? 1.0 : strike.weapon.category === "firearm" ? 0.75 : 0.4,
        });
        let hitCount = 0;
        let killCount = 0;
        let retaliatorName: string | null = null;
        let lootCash = 0;
        let lootWeaponName: string | null = null;
        const activeBuff = streetBuffRef.current && streetBuffRef.current.until > performance.now() ? streetBuffRef.current : null;
        const effectiveDmg = Math.round(strike.damage * (activeBuff ? activeBuff.dmgMult : 1));
        let pvpHitName: string | null = null;
        let pvpKilled = false;
        for (const npcId of strike.hitTargetIds) {
          if (npcId.startsWith("peer:")) {
            const pRes = remoteCrowd?.hitPeer(npcId, effectiveDmg, { x: fwdX, z: fwdZ });
            if (pRes?.hit) {
              hitCount++;
              pvpHitName = pRes.name;
              if (pRes.killed) { killCount++; pvpKilled = true; }
            }
            continue;
          }
          const res = npcs.hitNpc(npcId, effectiveDmg, { x: fwdX, z: fwdZ });
          if (res?.hit) {
            hitCount++;
            if (res.killed) killCount++;
            if (res.retaliates) {
              retaliatorName = res.name;
              worldBus.emit({
                type: "melee_hit",
                pos: playerPos,
                radius: 14,
                severity: 0.65,
                actorName: res.name,
                retaliates: true,
              });
            }
            if (res.loot) {
              lootCash += res.loot.cash;
              if (res.loot.weaponId) {
                urbanLife.setEquippedWeapon(res.loot.weaponId as GbaWeaponId, actor?.group);
                setEquippedWeaponId(res.loot.weaponId as GbaWeaponId);
                const a = urbanLife.reloadWeapon();
                setAmmoUi({ ammo: a.ammo, maxAmmo: a.maxAmmo, reloading: a.reloading });
                lootWeaponName = res.loot.weaponName ?? res.loot.weaponId;
              }
            }
          }
        }
        if (hitCount > 0) {
          // Visceral hitstop freeze-frame crunch + tactical crosshair hitmarker + combo counter + extra impact shake
          const isHs = Boolean(strike.headshot);
          scene2.addCameraShake?.(killCount > 0 || isHs ? 0.62 : 0.32, isHs ? 0.018 : 0.012);
          hitstopUntilRef.current = performance.now() + (killCount > 0 || isHs ? 72 : isShotgun || isExplosive || strike.heavy ? 54 : 36);
          const hmId = performance.now();
          const totalDmg = effectiveDmg * hitCount;
          setHitMarker({
            id: hmId,
            dmg: totalDmg,
            killed: killCount > 0,
            headshot: isHs,
            label: killCount > 0
              ? (isHs ? `💀 爆头秒杀 -${totalDmg}` : `💥 KO -${totalDmg}`)
              : isHs
                ? `💀 爆头 -${totalDmg}`
                : strike.heavy
                  ? `⚡ 重击 -${totalDmg}`
                  : `-${totalDmg}`,
          });
          setCombatCombo((prev) => {
            const nextCount = prev && prev.until > hmId ? prev.count + hitCount : hitCount;
            return { count: nextCount, until: hmId + 3400 };
          });
          window.setTimeout(() => {
            setHitMarker((cur) => (cur && cur.id === hmId ? null : cur));
          }, killCount > 0 || isHs ? 520 : 280);
        }
        if (lootCash > 0) {
          ledger.credit(lootCash);
          setHud((h) => ({ ...h, money: ledger.money }));
        }
        const lootNote = lootCash > 0 || lootWeaponName
          ? ` · 缴获${lootCash > 0 ? ` ¥${lootCash}` : ""}${lootWeaponName ? ` + 【${lootWeaponName}】` : ""}`
          : "";
        if (isExplosive) {
          const blastPt = strike.hitPoint ?? { x: playerPos.x + fwdX * 14, y: playerPos.y, z: playerPos.z + fwdZ * 14 };
          cityLaw.igniteFire(blastPt);
          cityLaw.dispatchFiretruck(blastPt);
          cityLaw.reportOffense(killCount > 0 ? 3 : 2, "街头重武器爆破 · 特警与119消防出动", playerPos);
          setHud((h) => ({
            ...h,
            toast: hitCount > 0
              ? `💥 ${strike.weapon.name} 轰爆命中 ${hitCount} 人！火警与特警紧急出动！`
              : `💥 ${strike.weapon.name} 剧烈爆炸引燃火情！119 消防车与警车正赶往现场！`,
          }));
        } else if (strike.weapon.category === "firearm" && hitCount === 0) {
          // Firing any gun in public GBA streets immediately triggers a 110 police alert!
          const starsAdd = isMinigun || isShotgun ? 2 : 1;
          cityLaw.reportOffense(
            starsAdd,
            isMinigun || isShotgun ? "公共街区重火力鸣枪 · 特警出动" : "公共街区非法持枪鸣枪 · 110 接警出动",
            playerPos,
          );
          const curStars = cityLaw.snapshot().wantedStars;
          setHud((h) => ({
            ...h,
            toast: `🚨 街头鸣枪触发 ${"★".repeat(Math.max(1, curStars))} 警情！110 巡警正在赶赴现场`,
          }));
        } else if (hitCount > 0) {
          playCombatSfx("hit");
          const nowHit = performance.now();
          if (nowHit > recentMeleeResetAt) recentMeleeHits = 0;
          recentMeleeHits += hitCount;
          recentMeleeResetAt = nowHit + 18000;
          // Casual 1-2 light melee taps don't summon 110 immediately; only gunfire, KO/kill, or sustained street brawl (3+ hits) does!
          const isSeriousAssault = strike.weapon.category === "firearm" || killCount > 0 || recentMeleeHits >= 3;
          if (isSeriousAssault) {
            cityLaw.reportOffense(
              isMinigun || killCount > 0 ? 2 : 1,
              killCount > 0 ? "重伤市民 · 警方通缉" : isMinigun ? "街头重机枪扫射 · 警方通缉" : "街头持续斗殴伤人 · 市民报警",
              playerPos,
            );
          }
          if (strike.weapon.id === "shotgun_m870" && strike.hitPoint) {
            cityLaw.igniteFire(strike.hitPoint);
          }
          setHud((h) => ({
            ...h,
            toast: pvpHitName
              ? (pvpKilled
                ? `🥊 玩家 PvP KO！你用【${strike.weapon.name}】击倒了在线「${pvpHitName}」(-${effectiveDmg} HP)！`
                : `🥊 玩家 PvP 互殴！你用【${strike.weapon.name}】击中「${pvpHitName}」(-${effectiveDmg} HP)！`)
              : killCount > 0
              ? `💥 击倒目标 (${strike.weapon.name} · -${strike.damage} HP)${lootNote} · 警报拉响！`
              : `🎯 命中 ${hitCount} 个目标 (-${strike.damage} HP)`,
          }));
          if (retaliatorName) {
            const attacker = retaliatorName;
            window.setTimeout(() => {
              if (!cancelled && !wastedRef.current && !vehicle.driving && !interiors.inside) {
                // Sleeping Dogs style Kung Fu Counter: holding Right-Click parries 100% of incoming retaliation!
                if (isAimingLocal) {
                  playCombatSfx("hit");
                  needs.enjoy(0, 15);
                  setHud((h) => ({
                    ...h,
                    mood: needs.mood,
                    toast: `⚡ 咏春听劲防反成功！化解 ${attacker} 反击 · 📱 市民拍下视频冲上「湾区热搜 #1」(+15 心情)`,
                  }));
                } else {
                  const defMult = streetBuffRef.current && streetBuffRef.current.until > performance.now() ? streetBuffRef.current.defMult : 1;
                  applyPlayerDamage(Math.round(14 * defMult), `${attacker} 反击受伤`);
                }
              }
            }, 650);
          }
        } else if (strike.weapon.category === "firearm") {
          cityLaw.reportOffense(isMinigun ? 2 : 1, isMinigun ? "街头重机枪扫射" : "街头非法鸣枪", playerPos);
          if (strike.weapon.id === "shotgun_m870") {
            const impactPt = strike.hitPoint ?? { x: playerPos.x + fwdX * 8, y: playerPos.y, z: playerPos.z + fwdZ * 8 };
            cityLaw.igniteFire(impactPt);
          }
        } else if (strike.hitEncounter) {
          playCombatSfx("hit");
          if (strike.hitEncounter.rewardMoney > 0) ledger.credit(strike.hitEncounter.rewardMoney);
          needs.enjoy(0, strike.hitEncounter.rewardMood);
          setHud((h) => ({
            ...h,
            money: ledger.money,
            mood: needs.mood,
            toast: `${strike.weapon.emoji} 【${strike.weapon.name}】破敌制胜！${strike.hitEncounter!.toastResult}`,
          }));
        }
      };
      triggerPlayerAttackRef.current = () => triggerPlayerAttack(false);
      triggerHeavyAttackRef.current = () => triggerPlayerAttack(true);
      triggerDodgeRollRef.current = () => {
        if (cancelled || wastedRef.current || interiors.inside || vehicle.driving || !body) return;
        const now = performance.now();
        if (now < dodgeInvulnUntilRef.current + 280) return;
        dodgeInvulnUntilRef.current = now + 520;
        const yaw = scene2.getCameraYaw();
        const p = body.position();
        urbanLife.spawnDodgeDust?.(p);
        body.move(-Math.sin(yaw), -Math.cos(yaw), 19.5);
        actor?.playDodgeRoll?.();
        scene2.addCameraShake?.(0.14, 0);
        setHud((h) => ({ ...h, toast: "🤸 360° 战术翻滚闪避！（短暂无敌帧）" }));
      };

      let prevCamDistBeforeAim: number | null = null;
      let pointerDownAt = { x: 0, y: 0, button: -1, time: 0 };
      const canvasEl = container;
      const onCanvasPointerDown = (e: PointerEvent) => {
        if (e.target !== canvasEl && !(e.target instanceof HTMLCanvasElement)) return;
        pointerDownAt = { x: e.clientX, y: e.clientY, button: e.button, time: performance.now() };
        if (photoFramingRef.current && (e.button === 0 || e.button === 2)) return;
        if (
          e.button === 2 &&
          !vehicle.driving &&
          !interiors.inside &&
          !wastedRef.current &&
          urbanLife.getEquippedWeapon().category === "firearm"
        ) {
          isAimingLocal = true;
          setAiming(true);
          if (prevCamDistBeforeAim === null) {
            prevCamDistBeforeAim = scene2.getStreetCameraDistance();
            scene2.setStreetCameraDistance(Math.min(prevCamDistBeforeAim, 3.4));
          }
        }
        if (e.button === 0 && isAimingLocal && !interiors.inside && !wastedRef.current) {
          isFireHeldLocal = true;
          triggerPlayerAttack();
        }
      };
      const onCanvasPointerUp = (e: PointerEvent) => {
        if (e.button === 2) {
          if (photoFramingRef.current) return;
          isAimingLocal = false;
          isFireHeldLocal = false;
          setAiming(false);
          if (prevCamDistBeforeAim !== null) {
            scene2.setStreetCameraDistance(prevCamDistBeforeAim);
            prevCamDistBeforeAim = null;
          }
          return;
        }
        if (e.button === 0 && photoFramingRef.current) {
          if (
            !parkRecordingRef.current &&
            pointerDownAt.button === 0 &&
            performance.now() - pointerDownAt.time < 260 &&
            Math.hypot(e.clientX - pointerDownAt.x, e.clientY - pointerDownAt.y) < 7
          ) takePhotoRef.current();
          return;
        }
        if (e.button === 0) {
          isFireHeldLocal = false;
          if (
            !isAimingLocal &&
            pointerDownAt.button === 0 &&
            performance.now() - pointerDownAt.time < 260 &&
            Math.hypot(e.clientX - pointerDownAt.x, e.clientY - pointerDownAt.y) < 7 &&
            (e.target === canvasEl || e.target instanceof HTMLCanvasElement)
          ) {
            triggerPlayerAttack();
          }
        }
      };
      const onCanvasContextMenu = (e: MouseEvent) => {
        if (e.target === canvasEl || e.target instanceof HTMLCanvasElement) e.preventDefault();
      };
      window.addEventListener("pointerdown", onCanvasPointerDown);
      window.addEventListener("pointerup", onCanvasPointerUp);
      window.addEventListener("contextmenu", onCanvasContextMenu);

      const onKeyDown = (e: KeyboardEvent) => {
        if (import.meta.env.DEV && e.altKey && e.code === "Digit8") {
          const p = body?.position();
          if (p && !interiors.inside && !vehicle.driving) {
            scene2.setYaw(0, true);
            vehicle.body.place(p.x, p.z, -Math.PI / 2, scene2.groundHeightAt(p.x, p.z));
          }
          return;
        }
        if (import.meta.env.DEV && e.altKey && e.code === "Digit9") {
          console.info("[block route]", JSON.stringify({
            player: body?.position(), car: vehicle.body.position(), driving: vehicle.driving,
          }));
          return;
        }
        if (e.isTrusted && !e.repeat) wakeSound();
        if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select, [contenteditable=true]")) return;
        if (matchesKeyAction(e.key, "map") && !e.repeat) {
          if (atlasVisible.current) {
            atlasVisible.current = false;
            setAtlasOpen(false);
          } else {
            openAtlas();
          }
          return;
        }
        if (atlasVisible.current) return;
        if (vehicle.driving && !e.defaultPrevented && !e.ctrlKey && !e.metaKey && !e.altKey) {
          const action = (Object.keys(vehicleControls) as (keyof typeof vehicleControls)[])
            .find((id) => matchesKeyAction(e.key, id));
          if (action) {
            e.preventDefault();
            if (!e.repeat) vehicleControls[action]();
            return;
          }
        }
        if (e.key === "/" && !e.shiftKey) {
          e.preventDefault();
          document.querySelector<HTMLInputElement>(`input[aria-label="${railServiceCopy(railService(regionId)).search}"]`)?.focus();
          return;
        }
        if (matchesKeyAction(e.key, "keybinds") && !e.repeat) {
          setKeybindsOpen((open) => !open);
          return;
        }
        if (matchesKeyAction(e.key, "camera") && !e.repeat) {
          const cur = scene2.getStreetCameraDistance();
          const next = cur < 5.0 ? 6.2 : cur < 8.5 ? 9.8 : 4.2;
          scene2.setStreetCameraDistance(next);
        }
        if (matchesKeyAction(e.key, "underground") && !e.repeat) undergroundToggleRef.current();
        if (matchesKeyAction(e.key, "night") && !e.repeat) toggleDay();
        if (matchesKeyAction(e.key, "weather") && !e.repeat) toggleWeather();
        // Number keys 1-9, 0, -, = quick weapon select (all 12 GTA / heavy weapons)
        const weaponSlotKeys = "1234567890-=";
        const weaponSlotIdx = weaponSlotKeys.indexOf(e.key);
        if (weaponSlotIdx >= 0 && !e.repeat && !interiors.inside && !vehicle.driving) {
          const spec = GBA_WEAPONS[weaponSlotIdx];
          if (spec) {
            urbanLife.setEquippedWeapon(spec.id, actor?.group);
            setEquippedWeaponId(spec.id);
            const a = urbanLife.getAmmoState();
            setAmmoUi({ ammo: a.ammo, maxAmmo: a.maxAmmo, reloading: a.reloading });
          }
        }
        if (matchesKeyAction(e.key, "cycleWeapon") && !e.repeat && !interiors.inside && !vehicle.driving) {
          const next = urbanLife.cycleWeapon(actor?.group);
          setEquippedWeaponId(next.id);
          const a = urbanLife.getAmmoState();
          setAmmoUi({ ammo: a.ammo, maxAmmo: a.maxAmmo, reloading: a.reloading });
        }
        if (matchesKeyAction(e.key, "reload") && !e.repeat && !interiors.inside && !vehicle.driving) {
          const a = urbanLife.reloadWeapon();
          setAmmoUi({ ammo: a.ammo, maxAmmo: a.maxAmmo, reloading: a.reloading });
          if (a.reloading) playCombatSfx("reload");
        }
        if (matchesKeyAction(e.key, "attack") && !interiors.inside && body) {
          triggerPlayerAttack();
        }
        if (matchesKeyAction(e.key, "firework") && !e.repeat && !interiors.inside && body) {
          urbanLife.triggerFireworkShow(body.position());
          needs.enjoy(0, 14);
          setHud((h) => ({ ...h, mood: needs.mood, toast: "🎆 湾区璀璨烟花升空绽放！心情 +14" }));
        }
      };
      window.addEventListener("keydown", onKeyDown);
      window.addEventListener("pointerdown", wakeSound);

      // Smart Spawn Strategy: first-time / fresh save wakes up inside the player's custom 3D home;
      // subsequent reloads remember whether the player was last indoors ("home") or outdoors ("outdoor").
      if (loadLastSpawnMode() === "home") {
        const bootBp = loadHomeBlueprint();
        const bootTpl = HOME_FLOORPLANS[bootBp.floorplanId];
        const bootSt = HOME_STYLE_PRESETS[bootBp.styleId];
        const homeName = `我的家 · ${bootTpl.name} (${bootSt.name})`;
        const homeSpawn = interiors.enterDefinition({
          id: `custom-home:boot:${bootBp.floorplanId}`,
          name: homeName,
          role: "home",
          customHomeBlueprint: bootBp,
          door: { x: anchors.playerSpawn.x, y: 0, z: anchors.playerSpawn.z },
          normal: { x: 0, z: 1 },
          size: { w: bootTpl.w, d: bootTpl.d, h: bootTpl.h },
        });
        if (homeSpawn) {
          moveIntoInterior(homeSpawn);
          setHud((h) => ({
            ...h,
            inside: homeName,
            toast: `🏡 欢迎回到【${homeName}】！走到入户门按 [E] 即可出门上街，或点「📐 家居设计」随时改造户型！`,
          }));
        }
      }

      let last = performance.now();
      let outdoorX = 0;
      let outdoorZ = 0;
      let hudAcc = 1;
      let perfAcc = 0;
      let backgroundFrame = 0;
      let highAircraft = false;
      let flightFrameMs = 20;
      let flightStreetDetailReduced = false;
      let flightHighDetail = false;
      const rideCamera = { view: new THREE.Vector3(), target: new THREE.Vector3() };
      const rideMoveInput = { x: 0, y: 0 };
      const rideMove = new THREE.Vector3();
      const rideOrientation = new THREE.Quaternion();
      const riderPosition = new THREE.Vector3();
      let wildlifeFrame = 0;
      let lastCoverageX = Infinity;
      let lastCoverageZ = Infinity;
      let audioMinute = Math.floor(scene2.getTimeOfDay() * 60);
      let audioTravel: "still" | "walk" = "still";
      let audioPlace: "street" | "indoor" = "street";
      let audioProbe = { x: anchors.playerSpawn.x, z: anchors.playerSpawn.z };
      let audioProbeAcc = 0;
      let lastPhaseMs: Record<string, number> = {};
      const phaseMaxMs: Record<string, number> = {};
      let nextShellCheck = 0;
      const recoverTrappedPlayer = (position: Vec3Like) => {
        if (activeUniqueScenicRef.current || aviationAndSports.snapshot().mode !== "none") return false;
        const foot = position.y - PLAYER_HEIGHT / 2;
        const building = buildingAt(streetBuildings(), { ...position, y: foot + 0.12 });
        if (!building || isInsideWowReplicaPark(position.x, position.z) || !shouldRecoverFromShell(building, position.x, position.z)) return false;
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
        const frameStartedAt = performance.now();
        const frameIntervalMs = nowMs - last;
        backgroundFrame++;
        const rawDt = Math.min(0.05, Math.max(0.001, frameIntervalMs / 1000));
        const dt = performance.now() < hitstopUntilRef.current ? rawDt * 0.08 : rawDt;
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
        const flightBeforePhysics = aviationAndSports.snapshot();
        timed("phys", () => {
          if (!highAircraft && !interiors.inside && !passenger) {
            const p = frameBody.position();
            scene2.updateStreetGround(vehicle.driving ? vehicle.body.position() : p, renderCity);
            const streetFocus = vehicle.driving ? vehicle.body.position() : p;
            elevatedRoads.update(streetFocus.x, streetFocus.z, true);
          }
          groundTiles.update(interiors.inside ? fullDetailFocus : frameBody.position(), vehicle.body.position());
          w.step(dt);
          if (!interiors.inside && !passenger && !vehicle.driving && !scenicMountState && flightBeforePhysics.mode !== "scuba_diving") {
            const pAfter = frameBody.position();
            const visGroundY = Math.max(terrainHeightAt(pAfter.x, pAfter.z), scene2.groundHeightAt(pAfter.x, pAfter.z));
            frameBody.clearTerrain(visGroundY);
          }
        });
        const driving = vehicle.driving;
        const flight = flightBeforePhysics;
        if (!driving && !passenger && !interiors.inside && !scenicMountState && nowMs >= nextShellCheck) {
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
          } else if (scenicMountState) {
            // Actor is rigidly parented to a moving SeatSocket (Ferris Wheel / Coaster / Cruise Ship / Cable Car).
            // Never run frameCharacter.update() here — it would overwrite local socket coordinates!
            actor?.setBikePedaling(0);
            const ride = scenicAttractions.snapshot();
            const curMode = ride.rideMode;
            if (curMode === "fireworks") {
              actor?.setState("idle");
            } else if ((curMode === "ferris" || (curMode === "cruise" && ride.cruiseDeckView !== "cabin")) && actor) {
              frameCharacter.readMoveInput(rideMoveInput);
              const { x: moveX, y: moveZ } = rideMoveInput;
              if (!atlasVisible.current && Math.hypot(moveX, moveZ) > 0.12) {
                const camYaw = scene2.getCameraYaw();
                const spd = curMode === "cruise" ? 2.4 : 1.45;
                scenicMountState.socket.getWorldQuaternion(rideOrientation).invert();
                rideMove.set(Math.cos(camYaw) * moveX - Math.sin(camYaw) * moveZ, 0,
                  -Math.sin(camYaw) * moveX - Math.cos(camYaw) * moveZ)
                  .applyQuaternion(rideOrientation).multiplyScalar(spd * dt);
                const nx = actor.group.position.x + rideMove.x;
                const nz = actor.group.position.z + rideMove.z;
                if (curMode === "cruise") {
                  actor.group.position.x = THREE.MathUtils.clamp(nx, -2.1, 2.1);
                  actor.group.position.z = THREE.MathUtils.clamp(nz, -6.0, 4.2);
                } else {
                  const r = Math.hypot(nx, nz);
                  const maxR = 0.85;
                  actor.group.position.x = r > maxR ? (nx / r) * maxR : nx;
                  actor.group.position.z = r > maxR ? (nz / r) * maxR : nz;
                }
                actor.setFacing(Math.atan2(rideMove.x, rideMove.z));
                actor.setState("walk");
              } else {
                const distFromSeat = Math.hypot(actor.group.position.x, actor.group.position.z);
                actor.setState(curMode === "cruise" ? "idle" : distFromSeat < 0.22 ? "sit" : "idle");
              }
            } else {
              actor?.setState("sit");
            }
            if (actor?.group.visible && flight.mode !== "helicopter") actor.update(dt);
            vehicle.update(dt);
          } else if (
            scenicAttractions.snapshot().entryPhase !== "none" ||
            scenicAttractions.snapshot().rideMode === "hiking" ||
            scenicAttractions.snapshot().rideMode === "bungee"
          ) {
            // Kinematic scenic path (Lianhua/Wutong Mountain hiking, Bungee, or Ticket Booth -> Queue -> Turnstile):
            // Never let frameCharacter.update() fight scenicAttractions' authoritative path pose!
            actor?.setBikePedaling(0);
            const snapK = scenicAttractions.snapshot();
            if (snapK.rideMode === "hiking") {
              const freeRoamIdle = snapK.hikeFreeRoam && Math.hypot(stickRef.current.x, stickRef.current.y) < 0.08;
              actor?.setState(snapK.hikeSummitReached || freeRoamIdle ? "idle" : "walk");
            } else if (snapK.rideMode === "bungee") {
              actor?.setState("idle");
            }
            actor?.update(dt);
            vehicle.update(dt);
          } else if (seatedBench) {
            const activeBench: BenchSeat = seatedBench;
            const moveOut = frameCharacter.hasMoveInput?.() ?? (Math.hypot(stickRef.current.x, stickRef.current.y) > 0.14);
            if (moveOut || interiors.inside || vehicle.driving || scenicMountState) {
              standUpFromBench();
              frameCharacter.update(dt, needs.speedMultiplier * navSpeedRef.current);
            } else {
              actor?.setBikePedaling(0);
              if (actor) {
                const benchActor = actor;
                const targetSeatY = activeBench.seatY;
                benchActor.group.position.set(activeBench.x, activeBench.floorY, activeBench.z);
                frameCharacter.syncFacing?.(activeBench.yaw);
                benchActor.setState("sit");
                benchActor.update(dt, () => benchActor.alignHipsToSurface?.(targetSeatY));
              }
            }
            vehicle.update(dt);
          } else {
            actor?.setBikePedaling(0);
            const curWeapon = urbanLife.getEquippedWeapon();
            const isCuffed = Boolean(actor?.group.getObjectByName("player-arrest-cuffs"));
            actor?.setWeaponPosture?.(
              isCuffed ? "cuffed" : interiors.inside ? "none" : weaponPostureFor(curWeapon.id),
              !isCuffed && (isAimingLocal || aiming) && !interiors.inside,
            );
            scene2.setAimZoom?.((isAimingLocal || aiming) && !interiors.inside && !driving);
            frameCharacter.update(dt, needs.speedMultiplier * navSpeedRef.current);
            if (photoFramingRef.current && !interiors.inside) {
              if (actor?.group) actor.group.visible = photoSelfieRef.current;
              actor?.setFacing(photoSelfieRef.current ? selfieFacingRef.current : scene2.getCameraYaw() + Math.PI);
            } else if (isAimingLocal && !interiors.inside) {
              frameCharacter.syncFacing?.(scene2.getCameraYaw() + Math.PI);
              if (isFireHeldLocal) triggerPlayerAttack();
            }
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
        const scenicSocketPos = scenicMountState
          ? (() => {
              const wp = scenicMountState.socket.getWorldPosition(new THREE.Vector3());
              return { x: wp.x, y: wp.y + 0.9, z: wp.z };
            })()
          : null;
        const focus = rider?.position ?? scenicSocketPos ?? (driving
          ? (vehicle.cameraFocus?.() ?? vehicle.body.renderPosition?.() ?? vehicle.body.position())
          : (frameBody.renderPosition?.() ?? frameBody.position()));
        // Enter smooth aerial streaming as soon as piloted aircraft lifts above street level (>=10-14m)
        // so high-speed flight (187-450 km/h) NEVER triggers synchronous street chunk/prop/nav rebuild stalls!
        highAircraft = Boolean(scenicSocketPos && flight.altitudeM >= (highAircraft ? 10 : 14) &&
          (flight.mode === "airplane" || flight.mode === "helicopter" || flight.mode === "flying_car" || flight.mode === "paraglider" || flight.mode === "hot_air_balloon"));
        const aboveStreet = Boolean(scenicSocketPos && flight.altitudeM >= 8 &&
          (flight.mode === "airplane" || flight.mode === "helicopter" || flight.mode === "flying_car" || flight.mode === "paraglider" || flight.mode === "hot_air_balloon"));
        const droneAboveStreet = flight.mode === "drone" && flight.droneCameraActive && flight.altitudeM >= 14;
        flightFrameMs = flight.flightPosition
          ? THREE.MathUtils.damp(flightFrameMs, Math.min(60, frameIntervalMs), 1.8, rawDt)
          : 20;
        const aerialPassenger = Boolean(
          passenger && (passenger.kind === "plane" || passenger.kind === "helicopter") && focus.y > 70,
        );
        const aerialView = highAircraft || aerialPassenger;
        // Hysteresis keeps the street detail steady as frame time recovers.
        flightStreetDetailReduced = aerialView || ((aboveStreet || droneAboveStreet) &&
          flightFrameMs >= (flightStreetDetailReduced ? 18 : 22));
        flightHighDetail = false;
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
        if (!passenger && !interiors.inside && driving && performance.now() >= shorelineCheckAt) {
          shorelineCheckAt = performance.now() + 180;
          const vPos = vehicle.body.position();
          const onBridge = vPos.y >= 0.7 || (elevatedRoads.deckHeightAt(vPos.x, vPos.z) ?? 0) > 0.15;
          if (vehicle.isWatercraft || onBridge || !isPointInDeepWater(vPos.x, vPos.z)) {
            lastDryDrivePosition = { x: vPos.x, z: vPos.z, heading: vehicle.body.heading() };
          } else {
            const localDryPosition = lastDryDrivePosition &&
              Math.hypot(lastDryDrivePosition.x - vPos.x, lastDryDrivePosition.z - vPos.z) <= 24 &&
              !isPointInDeepWater(lastDryDrivePosition.x, lastDryDrivePosition.z)
              ? lastDryDrivePosition : null;
            const nearbyLand = localDryPosition || !coastData ? null : nearestCoastalLand(coastData, vPos.x, vPos.z);
            const safe = localDryPosition ?? (nearbyLand && Math.hypot(nearbyLand.x - vPos.x, nearbyLand.z - vPos.z) <= 24 &&
              !isPointInDeepWater(nearbyLand.x, nearbyLand.z)
              ? { ...nearbyLand, heading: vehicle.body.heading() } : null);
            if (safe) {
              // Step 2.5m back away from water edge so the car never gets trapped oscillating on the bank
              const awayX = safe.x - vPos.x;
              const awayZ = safe.z - vPos.z;
              const awayLen = Math.hypot(awayX, awayZ);
              const rx = awayLen > 0.1 ? safe.x + (awayX / awayLen) * 2.5 : safe.x;
              const rz = awayLen > 0.1 ? safe.z + (awayZ / awayLen) * 2.5 : safe.z;
              const finalX = !isPointInDeepWater(rx, rz) ? rx : safe.x;
              const finalZ = !isPointInDeepWater(rx, rz) ? rz : safe.z;
              vehicle.body.place(finalX, finalZ, safe.heading, scene2.groundHeightAt(finalX, finalZ));
              setHud((h) => ({ ...h, toast: "🌊 前方深水区禁止驶入！已自动防涉水回退（卡住可点右下角 🎛️ 车控 → 🛟 脱困上路）" }));
            }
          }
        }
        if (!interiors.inside) fullDetailFocus = focus;
        // Stagger heavy spatial rebuilds across separate frames (max 1 per frame -> eliminates 50-60 FPS movement spikes!)
        let didSpatialRebuildThisFrame = false;
        if (!aerialView && !passenger && !interiors.inside && (
          collisionPunchRevision !== proBlocksLayer.punchRevision || collisionProDisplay !== buildingDisplayRef.current ||
          Math.hypot(focus.x - lastDynamicColliderFocus.x, focus.z - lastDynamicColliderFocus.z) > DYNAMIC_BUILDING_COLLISION_REFRESH_M)) {
          timed("colliders", () => refreshFullDetailColliders(fullDetailFocus));
          didSpatialRebuildThisFrame = true;
        } else if (!aerialView && pendingDynamicBuildings.length > 0 && !passenger && !interiors.inside) {
          timed("colliders", () => drainPendingDynamicColliders(8));
        }
        if (!aerialView && !didSpatialRebuildThisFrame && !passenger && !interiors.inside && fullCityTileIndex && Math.hypot(focus.x - lastRoadNavFocus.x, focus.z - lastRoadNavFocus.z) > 520) {
          timed("nav", () => roadNav?.setRoadsProgressive(renderCity.roads, { ...fullDetailFocus, y: 0 }, renderCity.buildings, renderCity.fixtures));
          lastRoadNavFocus = { x: focus.x, z: focus.z };
          didSpatialRebuildThisFrame = true;
        }
        if (!aerialView && !didSpatialRebuildThisFrame && !passenger && !interiors.inside && fullCityTileIndex && Math.hypot(focus.x - lastNpcRoadFocus.x, focus.z - lastNpcRoadFocus.z) > 520) {
          timed("npcNav", () => npcs.setLocalRoads(renderCity.roads, { ...fullDetailFocus, y: 0 }, renderCity.fixtures));
          lastNpcRoadFocus = { x: focus.x, z: focus.z };
        }
        if (!interiors.inside) {
          outdoorX = focus.x;
          outdoorZ = focus.z;
        }
        setLivePose(outdoorX, outdoorZ, scene2.getCameraYaw());
        // Remote crowd pedestrians politely yield instead of pushing the player around
        remoteCrowd?.update(dt, focus, scene2.camera, terrainHeightAt, driving);
        timed("npcs", () => { if (interiors.inside) interiors.update(dt, body?.position()); else if (!flightStreetDetailReduced) npcs.update(dt, fullDetailFocus); });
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
          !interiors.inside && !tunnelView && !aerialView && !flightStreetDetailReduced,
          npcs.pedestrianPositions(),
          scene2.getTimeOfDay(),
          Boolean(scenicMountState),
        ));
        let droneCamFocus: { x: number; y: number; z: number } | null = null;
        let aircraftCameraDistance: number | undefined;
        let rideCameraActive = false;
        timed("street.total", () => {
          const hour = scene2.getTimeOfDay();
          timed("streetscape", () => streetscape.update(dt, hour, focus, cameraMode === "map", !interiors.inside && !flightStreetDetailReduced));
          timed("mappedSigns", () => mappedSigns.update(focus.x, focus.z, !flightStreetDetailReduced && !interiors.inside && cameraMode === "street", dt));
          amenities.update(focus.x, focus.z, hour, !flightStreetDetailReduced && !interiors.inside && cameraMode === "street");
          streamedStreetBarriers?.update(focus.x, focus.z, !flightStreetDetailReduced && !interiors.inside && cameraMode === "street");
          if (!airport && flightHome && !interiors.inside && Math.hypot(focus.x - flightHome.x, focus.z - flightHome.z) < 8_000) {
            airport = createBaoanAirport(scene, flightHome, hubs.airport ? [hubs.airport.runway] : undefined);
          }
          airport?.update(focus.x, focus.z, !interiors.inside && !tunnelView);
          timed("marketClock", () => market?.setTime(hour));
          timed("urbanLife", () => urbanLife.update(dt, focus, hour, !interiors.inside && cameraMode === "street"));
          timed("cityLaw", () => {
            escortPoseRef.current = null;
            const curSpeedKmh = driving ? vehicle.body.speedKmh() : 0;
            cityLaw.update(dt, focus, curSpeedKmh, driving, Boolean(interiors.inside), wastedRef.current);
            const ep = escortPoseRef.current as { x: number; y: number; z: number; yaw: number } | null;
            if (ep) {
              // Phase-lock camera & focus to the escort cruiser in the EXACT same frame (eliminates 1-frame lag jitter & trunk near-plane flicker!)
              focus.x = ep.x;
              focus.y = ep.y + 1.1;
              focus.z = ep.z;
              droneCamFocus = { x: ep.x, y: ep.y + 1.15, z: ep.z };
              aircraftCameraDistance = 8.4;
              scene2.nudgeYawToward?.(ep.yaw + Math.PI, dt, 3.0);
            }
            vehicleDamage.update(dt);
            if (driving && !interiors.inside) cityLaw.checkSpeeding(curSpeedKmh, focus);
          });
          timed("livingDiorama", () => livingDiorama.update(dt, focus, hour, rainActive, cameraMode === "map"));
          timed("regionBackdrop", () => {
            greaterBayWorld.update(fullDetailFocus);
            aerialBackdrop?.update(fullDetailFocus);
          });
          if (!interiors.inside && !tunnelView && !aerialView) timed("cityTiles", () => fullCityTiles?.update(focus));
          timed("groundCover", () => {
            const onStreetGround = !interiors.inside && !tunnelView && cameraMode === "street" && !scenicMountState;
            streamedGroundCover?.update(!interiors.inside, cameraMode === "map", focus);
            tidewaterMeadow.update(focus, dt, renderCity.greenAreas, onStreetGround);
            streetMicroEcology.update(fullDetailFocus, renderCity.roads, onStreetGround, dt);
            const czRes = constructionZones.update(
              dt,
              fullDetailFocus,
              renderCity.roads,
              regionId,
              !interiors.inside && !tunnelView && cameraMode === "street",
            );
            if (czRes.dividendEarned) {
              ledger.credit(czRes.dividendEarned);
              setHud((h) => ({ ...h, money: ledger.money, toast: czRes.completedToast ?? h.toast }));
            } else if (czRes.completedToast) {
              setHud((h) => ({ ...h, toast: czRes.completedToast! }));
            } else if (czRes.warningToast) {
              setHud((h) => ({ ...h, toast: czRes.warningToast! }));
            }
            const scRes = scenicAttractions.update(
              dt,
              fullDetailFocus,
              actor?.group,
              !interiors.inside && !tunnelView && cameraMode === "street",
              { moveX: stickRef.current.x, moveZ: stickRef.current.y, camYaw: scene2.getCameraYaw() },
            );
            const avSnapNow = flight;
            if (avSnapNow.mode !== "helicopter") helicopterControls.set(0, 0, 0, 0);
            let avSeatSocket: THREE.Object3D | null = null;
            let avMountYaw: number | null = null;
            let avScubaMotion: ReturnType<AviationAndSportsSystem["update"]>["scubaMotion"];
            let avSportsPose: "none" | "bball_dribble" | "bball_shoot" | "bball_dunk" | "football_kick" | "football_bicycle" | "pp_ready" | "pp_swing" | "badm_ready" | "badm_smash" | "fishing_hold" | "fishing_cast" | "fishing_bait" | "fishing_fight" | "fishing_net" | "fishing_keepnet" | "archery_draw" | "guitar_play" | "bass_play" | "keys_play" | "drums_play" | "spearfishing" | "hiking_pole" | "camp_roast" | "camp_eat" | "camp_eat_steak" | "camp_eat_oyster" | "camp_eat_wing" | "camp_eat_corn" | "camp_drink_beer" = "none";
            let avSportsActionT = 0;
            if (avSnapNow.mode !== "none") {
              const keys = avKeysRef.current;
              const helicopter = avSnapNow.mode === "helicopter";
              const steer = Number(keys.has("KeyD") || (!helicopter && keys.has("ArrowRight"))) -
                Number(keys.has("KeyA") || (!helicopter && keys.has("ArrowLeft")));
              const pedals = Number(keys.has("KeyE") || keys.has("ArrowRight") || keys.has("yawRight")) -
                Number(keys.has("KeyQ") || keys.has("ArrowLeft") || keys.has("yawLeft"));
              const throttle = Number(keys.has("KeyS") || keys.has("ArrowDown")) - Number(keys.has("KeyW") || keys.has("ArrowUp"));
              const input = {
                moveX: THREE.MathUtils.clamp(stickRef.current.x + steer, -1, 1),
                moveZ: THREE.MathUtils.clamp(stickRef.current.y + throttle, -1, 1),
                yawInput: pedals,
                ascend: keys.has("Space") || keys.has("ascend"),
                descend: keys.has("KeyC") || keys.has("ShiftLeft") || keys.has("ShiftRight") || keys.has("descend"),
                camYaw: scene2.getCameraYaw(),
                allowHighDetail: flightHighDetail,
              };
              if (helicopter) {
                helicopterControls.w = THREE.MathUtils.damp(helicopterControls.w, pedals, 12, dt);
                helicopterControls.x = THREE.MathUtils.damp(helicopterControls.x, input.moveX, 12, dt);
                helicopterControls.y = THREE.MathUtils.damp(helicopterControls.y, input.moveZ, 12, dt);
                helicopterControls.z = THREE.MathUtils.damp(
                  helicopterControls.z, Number(input.ascend) - Number(input.descend), 12, dt,
                );
              }
              if (avSnapNow.mode === "scuba_diving") {
                frameCharacter.readMoveInput(rideMoveInput);
                input.moveX = rideMoveInput.x;
                input.moveZ = rideMoveInput.y;
                input.ascend = keys.has("KeyR") || keys.has("ascend");
                input.descend = keys.has("KeyC") || keys.has("descend");
                input.yawInput = Number(keys.has("KeyE") || keys.has("yawRight")) -
                  Number(keys.has("KeyQ") || keys.has("yawLeft"));
              }
              if (avSnapNow.mode === "wild_fishing") {
                const aimDir = Number(keys.has("KeyD") || keys.has("ArrowRight")) - Number(keys.has("KeyA") || keys.has("ArrowLeft"));
                aviationAndSports.setWildFishingControl?.({
                  aimDir,
                  holdAction: keys.has("Space") || keys.has("fishHold"),
                });
              }
              if (avSnapNow.mode === "hunting") {
                const aimPitchDir = Number(keys.has("KeyR") || keys.has("ArrowUp")) - Number(keys.has("KeyC") || keys.has("ArrowDown"));
                aviationAndSports.setHuntingControl?.({
                  aimPitchDir,
                  holdDraw: keys.has("Space") || keys.has("huntHold"),
                });
              }
              const avRes = aviationAndSports.update(dt, fullDetailFocus, actor?.group, input);
              avSeatSocket = aviationAndSports.getMountSeatSocket();
              avScubaMotion = avRes.scubaMotion;
              avSportsPose = avRes.sportsPose ?? "none";
              avSportsActionT = avRes.sportsActionT ?? 0;
              if (avRes.rewardYuan) ledger.credit(avRes.rewardYuan);
              if (avRes.rewardMood) needs.enjoy(0, avRes.rewardMood);
              if (avRes.toast) setHud((h) => ({ ...h, money: ledger.money, mood: needs.mood, toast: avRes.toast! }));
              if (avRes.overridePlayerPos) {
                avMountYaw = avRes.overridePlayerPos.yaw;
                if (avSnapNow.mode === "beach_concert" && actor) {
                  const { x, y, z, yaw } = avRes.overridePlayerPos;
                  body?.setMounted?.(true);
                  body?.setPosition?.(x, y + 0.9, z);
                  actor.group.position.set(x, y, z);
                  actor.setFacing(yaw);
                  actor.setState("idle");
                }
                if (avSnapNow.mode === "scuba_diving" && actor) {
                  const { x, y, z, yaw } = avRes.overridePlayerPos;
                  body?.setMounted?.(true);
                  body?.setPosition?.(x, y, z);
                  actor.group.position.set(x, y, z);
                  actor.setFacing(yaw);
                  const front = scubaFrontCamera.current;
                  const standing = avScubaMotion?.grounded === true;
                  const walkingOnSeabed = standing && (avScubaMotion?.effort ?? 0) > 0.08;
                  actor.setState(walkingOnSeabed ? "walk" : "idle");
                  // Allow free mouse-orbit camera turning underwater (just like on land!);
                  // only lock rideCamera when user explicitly toggles front selfie view (`V`).
                  if (front) {
                    const offset = standing ? 2.35 : 3.65;
                    const viewY = y + (standing ? 1.28 : 0.64);
                    const lookAhead = !standing ? 1.14 : 0;
                    rideCamera.view.set(x + Math.sin(yaw) * offset, Math.min(-0.30, viewY), z + Math.cos(yaw) * offset);
                    rideCamera.target.set(x + Math.sin(yaw) * lookAhead, y + (standing ? 1.12 : 0.16), z + Math.cos(yaw) * lookAhead);
                    rideCameraActive = true;
                  } else if (Math.abs(input.yawInput ?? 0) > 0.01) {
                    scene2.setYaw(yaw + Math.PI, false);
                  }
                }

                if (avSnapNow.mode === "airplane" || avSnapNow.mode === "helicopter" || avSnapNow.mode === "flying_car" || avSnapNow.mode === "hot_air_balloon") {
                  droneCamFocus = avRes.overridePlayerPos;
                  aircraftCameraDistance = avSnapNow.mode === "airplane" ? 27 : avSnapNow.mode === "hot_air_balloon" ? 16 : avSnapNow.mode === "helicopter" ? 13 : 8.8;
                }
              }
              if (avRes.droneCamPos) {
                const { x, y, z, lookX, lookY, lookZ } = avRes.droneCamPos;
                droneCamFocus = { x, y, z };
                rideCamera.view.set(x, y, z);
                rideCamera.target.set(lookX, lookY, lookZ);
                rideCameraActive = true;
              }
            }
            actor?.setSlopeGrade?.(scRes.slopeDeg ?? 0);
            const scSnapNow = scenicAttractions.snapshot();
            const curScenicMode = scSnapNow.rideMode;
            const diving = avSnapNow.mode === "scuba_diving";
            actor?.setSwimwear?.(curScenicMode === "swimming" || avSnapNow.mode === "surfing" || diving, diving);
            actor?.setScubaGear?.(diving, avScubaMotion);
            actor?.setSwimPose?.(avSnapNow.mode === "scuba_diving" && !avScubaMotion?.grounded ? "freestyle" : (scRes.swimPose ?? "none"));
            const scenicFishingPose =
              scSnapNow.fishingPhase === "bite"
                ? "fishing_cast"
                : scSnapNow.fishingPhase !== "idle"
                  ? "fishing_hold"
                  : "none";
            const hikingPoleActive = curScenicMode === "hiking" || avSportsPose === "hiking_pole";
            actor?.setSportsPose?.(
              hikingPoleActive ? "hiking_pole" : avSportsPose !== "none" ? avSportsPose : scenicFishingPose,
              avSportsActionT,
            );
            if (diving && avScubaMotion?.grounded) {
              actor?.alignScubaFeetToFloor?.(avScubaMotion.floorY);
            }
            if (curScenicMode === "swimming" && scRes.swimPose && scRes.swimPose !== "none") {
              // Suppress Mixamo running/walking knee-bend clip while swimming so the procedural
              // swimming stroke skeleton animation drives arms & straight kicking legs cleanly!
              actor?.setState("idle");
            }
            const curEntryPhase = scSnapNow.entryPhase;
            const touringPark = curScenicMode === "world_plaza" || isInsideWowReplicaPark(fullDetailFocus.x, fullDetailFocus.z);
            if (touringPark !== wowTourRef.current) {
              wowTourRef.current = touringPark;
              setWowTouring(touringPark);
            }
            const seatSocket = scenicAttractions.getRideSeatSocket(curScenicMode);
            if (scRes.turnstileVerified) {
              sfx("chime");
              setScenicSnap(scSnapNow);
            }
            if (scRes.completedRideMode) {
              sfx("chime");
              setScenicSnap(scSnapNow);
              if (scRes.completedRideMode === "fireworks") scene2.setYaw(Math.PI, true);
              if (scRes.enterInteriorName) {
                body?.setMounted?.(false);
                gameRef.current?.enterFilmSet?.({
                  id: "scenic-wow-theater",
                  name: scRes.enterInteriorName,
                  layout: "worldTheater",
                  role: "shop",
                  w: 16,
                  d: 13,
                  h: 4.8,
                });
                const curSc = activeUniqueScenicRef.current;
                const expSc = curSc ? SCENIC_UNIQUE_EXPERIENCES[curSc.spotId] : null;
                if (curSc && expSc && actor) {
                  scenicPhysicalWorld.activateCheckpoints(
                    curSc.spotId,
                    { x: actor.group.position.x, y: actor.group.position.y, z: actor.group.position.z },
                    expSc.steps,
                    curSc.doneSteps,
                    true,
                  );
                }
              }
            }
            // Update physical 3D scenic checkpoints, Whale Shark tunnel animations, & real ride-milestone auto-progression
            const curSc = activeUniqueScenicRef.current;
            const pPos = actor?.group.position ?? { x: fullDetailFocus.x, y: scene2.groundHeightAt(fullDetailFocus.x, fullDetailFocus.z), z: fullDetailFocus.z };
            const pwRes = scenicPhysicalWorld.update(dt, { x: pPos.x, y: pPos.y, z: pPos.z });
            if (curSc) {
              if (pwRes.triggeredStepId) {
                advanceUniqueScenicStep(curSc.spotId, pwRes.triggeredStepId);
              }
              // Physical ride / activity milestone progression (zero fake clicks!)
              const done = curSc.doneSteps;
              const elapsedR = scSnapNow.rideElapsedSec ?? 0;
              if (!done.includes("s1")) {
                if (
                  scRes.turnstileVerified ||
                  (curScenicMode !== "none" && curScenicMode !== "world_plaza" && curScenicMode !== "world_theater") ||
                  scSnapNow.fishingPhase !== "idle"
                ) {
                  advanceUniqueScenicStep(curSc.spotId, "s1");
                }
              }
              if (done.includes("s1") && !done.includes("s2")) {
                const hitClimax =
                  (curScenicMode === "ferris" && (scSnapNow.rideAltitudeM >= 22 || elapsedR >= 6)) ||
                  (curScenicMode === "coaster" && (scSnapNow.rideSpeedKmh >= 65 || elapsedR >= 5)) ||
                  (curScenicMode === "cable_car" && scSnapNow.hikeProgressPct >= 45) ||
                  (curScenicMode === "hiking" && scSnapNow.hikeProgressPct >= 45) ||
                  (curScenicMode === "bungee" && (scSnapNow.rideSpeedKmh >= 45 || elapsedR >= 3.2)) ||
                  (curScenicMode === "cruise" && ((scSnapNow.cruiseProgressPct ?? 0) >= 22 || elapsedR >= 6)) ||
                  (curScenicMode === "disneyland" && elapsedR >= 5) ||
                  (curScenicMode === "fireworks" && elapsedR >= 4.5) ||
                  (curScenicMode === "swimming" && (scSnapNow.swimDistanceM ?? 0) >= 8) ||
                  (scSnapNow.fishingPhase === "bite" || (scSnapNow.fishCaughtCount ?? 0) > 0);
                if (hitClimax) advanceUniqueScenicStep(curSc.spotId, "s2");
              }
              if (done.includes("s2") && !done.includes("s3")) {
                const hitFinish =
                  (curScenicMode === "ferris" && (scSnapNow.rideAltitudeM >= 35 || elapsedR >= 13)) ||
                  (curScenicMode === "coaster" && elapsedR >= 11) ||
                  (curScenicMode === "cable_car" && (scSnapNow.hikeSummitReached || scSnapNow.hikeProgressPct >= 96)) ||
                  (curScenicMode === "hiking" && (scSnapNow.hikeSummitReached || scSnapNow.hikeProgressPct >= 96)) ||
                  (curScenicMode === "bungee" && (scSnapNow.hikeSummitReached || elapsedR >= 6.8)) ||
                  (curScenicMode === "cruise" && ((scSnapNow.cruiseProgressPct ?? 0) >= 55 || elapsedR >= 13)) ||
                  (curScenicMode === "disneyland" && elapsedR >= 11) ||
                  (curScenicMode === "fireworks" && elapsedR >= 10) ||
                  (curScenicMode === "swimming" && (scSnapNow.swimDistanceM ?? 0) >= 20) ||
                  (scSnapNow.fishCaughtCount ?? 0) > 0;
                if (hitFinish) advanceUniqueScenicStep(curSc.spotId, "s3");
              }
              if (scenicUiSyncAcc > 0.22 && pwRes.checkpoints.length > 0) {
                setScenicCheckpoints(pwRes.checkpoints);
              }
            }
            const activeSeatSocket = avSeatSocket ?? seatSocket;
            if (activeSeatSocket && actor && !driving) {
              // Unified parent-child socket mount via motionBinding.ts (Ferris-Wheel-grade ZERO jitter, rigid full-body lock!)
              const isAvMount = Boolean(avSeatSocket);
              const isHelicopterPilot = isAvMount && avSnapNow.mode === "helicopter";
              const isCruiseCabin = !isAvMount && curScenicMode === "cruise" && scSnapNow.cruiseDeckView === "cabin";
              const isGliderStance =
                isAvMount && (
                  avSnapNow.mode === "skateboard" ||
                  avSnapNow.mode === "roller_skates" ||
                  avSnapNow.mode === "surfing" ||
                  avSnapNow.mode === "skiing"
                );
              const isActiveSportMount =
                isAvMount && (
                  avSnapNow.mode === "coastal_cycling" ||
                  avSnapNow.mode === "skateboard" ||
                  avSnapNow.mode === "roller_skates" ||
                  avSnapNow.mode === "surfing" ||
                  avSnapNow.mode === "kayak" ||
                  avSnapNow.mode === "skiing"
                );
              const isStandingDeck =
                (isAvMount && (avSnapNow.mode === "hot_air_balloon" || isGliderStance)) ||
                (!isAvMount && ((curScenicMode === "cruise" && !isCruiseCabin) || curScenicMode === "fireworks"));
              const mountChanged = !scenicMountState || scenicMountState.socket !== activeSeatSocket;
              if (mountChanged) {
                if (character?.getStance?.() !== "stand") {
                  character?.setStance?.("stand");
                  setPlayerStance("stand");
                }
                if (scenicMountState) unmountActorFromSocket(scenicMountState, scene);
                scenicMountState = mountActorToSocket(actor, activeSeatSocket, {
                  pose: isStandingDeck ? "idle" : "sit",
                  enclosedCabin: isAvMount && (avSnapNow.mode === "airplane" || avSnapNow.mode === "flying_car"),
                });
                // Flush animation crossfade immediately on mount so standing sports never freeze mid-sit!
                actor.update(0.35);
              }
              body?.setMounted?.(true);
              if (actor.group.visible) {
                if (isHelicopterPilot) {
                  if (mountChanged) {
                    pilotPoseTime = 0;
                    pilotPoseSettling = 0.3;
                  }
                  pilotPoseTime = Math.min(0.067, pilotPoseTime + dt);
                  if (mountChanged || (pilotPoseTime >= 1 / 30 &&
                      (pilotPoseSettling > 0 || (Math.abs(lastPilotControls.x - helicopterControls.x) > 0.01 ||
                        Math.abs(lastPilotControls.y - helicopterControls.y) > 0.01 ||
                        Math.abs(lastPilotControls.z - helicopterControls.z) > 0.01 ||
                        Math.abs(lastPilotControls.w - helicopterControls.w) > 0.01)))) {
                    const pilot = actor;
                    timed("helicopterPilot", () => updateHelicopterPilot(pilot, pilotPoseTime, helicopterControls));
                    lastPilotControls.copy(helicopterControls);
                    pilotPoseSettling -= pilotPoseTime;
                    pilotPoseTime = 0;
                  }
                } else if (isActiveSportMount) {
                  const rigState = aviationAndSports.getSportRigState?.();
                  if (rigState) {
                    const rider = actor;
                    timed("sportRiderIK", () => updateSportRiderPose(rider, rigState, dt));
                  } else {
                    actor.update(dt);
                  }
                } else if (mountChanged) {
                  actor.update(dt);
                }
              }
              // Auto head-clearance ducking for enclosed rides (active sports use full-body 2-bone IK directly)
              const tallExcess = isActiveSportMount || isStandingDeck || isAvMount
                ? 0
                : Math.max(0, (actor.group.scale.y - 1.02) * 2.5);
              actor.setDuckAmount?.(Math.min(0.65, tallExcess));
              activeSeatSocket.updateWorldMatrix(true, false);
              const followRider = !isAvMount && ((curScenicMode === "cruise" && !isCruiseCabin) || curScenicMode === "ferris");
              const sockWorld = (followRider ? actor.group : activeSeatSocket).getWorldPosition(riderPosition);
              body?.setPosition?.(sockWorld.x, sockWorld.y + 0.9, sockWorld.z);
              // Keep camera `focus` 100% phase-locked to the post-update socket (ZERO 1-frame jitter!)
              focus.x = sockWorld.x;
              focus.y = sockWorld.y + (isCruiseCabin ? 0.58 : 0.9);
              focus.z = sockWorld.z;
              if (isCruiseCabin) {
                activeSeatSocket.localToWorld(rideCamera.view.set(0, 1.06, 0.96));
                activeSeatSocket.localToWorld(rideCamera.target.set(0.12, 0.92, 4.2));
                rideCameraActive = true;
              }
              if (isAvMount && avMountYaw !== null) {
                // Frame the pilot through the side glazing beside the tail boom.
                const chaseYaw = avMountYaw + Math.PI + (isHelicopterPilot ? 1.1 : 0);
                if (mountChanged) scene2.setYaw(chaseYaw, true);
                else if (!isHelicopterPilot) scene2.nudgeYawToward?.(chaseYaw, dt, 3.4);
              } else if (scRes.overridePlayerPos && (curScenicMode === "coaster" || curScenicMode === "cable_car")) {
                scene2.setYaw(scRes.overridePlayerPos.yaw + Math.PI, false);
              }
              // Keep night sky locked during night cruises & fireworks shows even when real-time clock sync is active
              if (
                ((curScenicMode === "cruise" && scSnapNow.cruiseNightLights) || curScenicMode === "fireworks") &&
                Math.abs(hourRef.current - 20.8) > 1.2
              ) {
                hourRef.current = 20.8;
                scene2.setTimeOfDay(20.8);
              }
            } else {
              if (scenicMountState) {
                unmountActorFromSocket(scenicMountState, scene);
                scenicMountState = null;
                body?.setMounted?.(false);
                actor?.setDuckAmount?.(0);
              }
              const scenicKinematic = curScenicMode === "bungee" || curScenicMode === "hiking" || curEntryPhase !== "none";
              if (scenicKinematic && !driving) {
                body?.setMounted?.(true);
              } else if (!driving && curScenicMode === "world_plaza") {
                body?.setMounted?.(false);
              }
              if (scRes.overridePlayerPos && !scRes.enterInteriorName) {
                const ox = scRes.overridePlayerPos.x;
                const oy = scRes.overridePlayerPos.y;
                const oz = scRes.overridePlayerPos.z;
                body?.setPosition?.(ox, oy, oz);
                if (actor) {
                  actor.group.position.set(ox, oy - 0.85, oz);
                  actor.setFacing(scRes.overridePlayerPos.yaw);
                  if (curEntryPhase !== "none") {
                    actor.setState(curEntryPhase === "booth" ? "idle" : "walk");
                    actor.update(dt);
                  } else if (curScenicMode === "hiking") {
                    const hikePct = scenicAttractions.snapshot().hikeProgressPct;
                    actor.setState(hikePct < 100 ? "walk" : "idle");
                    actor.update(dt);
                  }
                }
                if (curScenicMode === "hiking") {
                  scene2.setYaw(scRes.overridePlayerPos.yaw + Math.PI, false);
                }
              }
            }
            if (avSnapNow.mode === "camping" && actor) {
              if (campBedActive && frameCharacter.hasMoveInput?.()) {
                leaveCampBed();
              }
              if (campBedActive) {
                const bed = aviationAndSports.getCampBedPose?.();
                if (bed) {
                  actor.group.position.set(bed.x, bed.y, bed.z);
                  actor.setFacing(bed.yaw);
                  actor.update(dt);
                }
              }
              const pos = actor.group.position;
              const campFacingYaw = (scene2.getYaw?.() ?? (actor.group.rotation.y + Math.PI)) + Math.PI;
              const view = aviationAndSports.getCampView(pos.x, pos.z, campFacingYaw);
              if (view) {
                rideCamera.view.set(view.x, view.y, view.z);
                rideCamera.target.set(pos.x, pos.y + (campBedActive ? 0.52 : 1.18), pos.z);
                rideCameraActive = true;
              }
            } else if (campBedActive) {
              leaveCampBed();
            }
            if (avSnapNow.mode === "wild_fishing") aviationAndSports.updateFishingLine(actor?.group);
            if (hikingPoleActive) {
              actor?.updateTrekkingPole?.(
                scRes.hikingGroundHeightAt ?? terrainHeightAt,
                curScenicMode === "hiking" ? scRes.hikingMoving === true : frameCharacter.hasMoveInput?.() === true,
              );
            }
            if (scRes.setSkyHour !== undefined) {
              hourRef.current = scRes.setSkyHour;
              scene2.setTimeOfDay(scRes.setSkyHour);
            }
            if (scRes.toast) {
              setHud((h) => ({ ...h, toast: scRes.toast! }));
            }
            scenicUiSyncAcc += dt;
            const uiSyncInterval = (avSnapNow.mode === "wild_fishing" || avSnapNow.mode === "hunting") ? 0.14 : 0.48;
            if (scenicUiSyncAcc >= uiSyncInterval) {
              scenicUiSyncAcc = 0;
              const avNow = aviationAndSports.snapshot();
              if (avNow.mode !== "none") {
                const wf = avNow.wildFishing;
                const cc = avNow.concert;
                const ht = avNow.hunting;
                const avSig = wf
                  ? `wf|${wf.phase}|${wf.castPower}|${wf.aimAngleDeg}|${wf.fightProgress}|${wf.lineTension}|${wf.fishSurging ? 1 : 0}|${wf.keepnetCount}|${wf.rodOnStand ? 1 : 0}|${wf.hasBait ? 1 : 0}|${avNow.score}`
                  : ht
                    ? `ht|${ht.charging ? 1 : 0}|${ht.chargePct}|${ht.aimPitchDeg}|${ht.eagleEye ? 1 : 0}|${ht.boarsHit}|${ht.snakesHit}|${ht.targetsHit}|${ht.lockedName}|${avNow.score}|${avNow.combo}`
                    : cc
                      ? `cc|${cc.currentSongId}|${cc.playing ? 1 : 0}|${Math.floor(cc.elapsedSec)}|${cc.lyric}|${cc.playerRole}|${cc.bandMix.drums ? 1 : 0}${cc.bandMix.bass ? 1 : 0}${cc.bandMix.keys ? 1 : 0}${cc.bandMix.lead ? 1 : 0}|${avNow.score}|${avNow.combo}`
                      : `${avNow.mode}|${avNow.score}|${avNow.combo}|${avNow.altitudeM}|${avNow.speedKmh}|${avNow.droneCameraActive ? 1 : 0}|${avNow.campTableItems?.length ?? 0}`;
                if (avSig !== lastAvUiSig) {
                  lastAvUiSig = avSig;
                  setAvSnap(avNow);
                }
              } else if (lastAvUiSig) {
                lastAvUiSig = "";
              }
              const snap = scenicAttractions.snapshot();
              const nearBooth =
                snap.rideMode === "none" && snap.entryPhase === "none" && !interiors.inside && !driving
                  ? scenicAttractions.nearestTicketBooth?.(fullDetailFocus.x, fullDetailFocus.z, 5.4) ?? null
                  : null;
              const nextBoothSpot = nearBooth ? (ALL_GBA_SCENIC_SPOTS.find((s) => s.id === nearBooth.spotId) ?? null) : null;
              if (nextBoothSpot?.id !== nearbyTicketSpotRef.current?.id) {
                nearbyTicketSpotRef.current = nextBoothSpot;
                setNearbyTicketSpot(nextBoothSpot);
              }
              if (snap.rideMode !== "none" || snap.entryPhase !== "none" || snap.fishingPhase !== "idle" || snap.activeLifeAction !== null) {
                const sig = `${snap.rideMode}|${snap.entryPhase}|${Math.round(snap.rideAltitudeM / 2)}|${snap.hikeProgressPct}|${snap.rideSpeedKmh}|${snap.fishingPhase}|${snap.activeLifeAction ?? ""}`;
                if (sig !== lastScenicUiSig) {
                  lastScenicUiSig = sig;
                  setScenicSnap(snap);
                }
              }
            }
          });
          timed("gbaLandmarks", () => {
            const ferrisLoc = scenicAttractions.getAttractionLocations().ferris;
            const scSnapLand = scenicAttractions.snapshot();
            const nearPlayableFerris =
              scSnapLand.rideMode === "ferris" ||
              scSnapLand.entryPhase !== "none" ||
              Math.hypot(ferrisLoc.x - fullDetailFocus.x, ferrisLoc.z - fullDetailFocus.z) < 500;
            gbaLandmarks.update(
              fullDetailFocus,
              dt,
              !interiors.inside && !tunnelView && buildingDisplayRef.current.landmarks,
              buildingDisplayRef.current.enabledRegions,
              nearPlayableFerris,
            );
            // Landmark models stream in asynchronously; attach their mesh colliders once loaded.
            const nowMs = performance.now();
            if (landmarkColliderDisplay !== buildingDisplayRef.current ||
                (pendingLandmarkColliders.size && !interiors.inside && nowMs >= landmarkColliderRetryAt)) {
              landmarkColliderRetryAt = nowMs + 500;
              refreshLandmarkColliders(fullDetailFocus);
            }
          });
          const rawNight = hour >= 19.75 || hour < 5.75 ? 1 : hour >= 18.25 ? (hour - 18.25) / 1.5 : hour < 7 ? (7 - hour) / 1.25 : 0;
          const nightFactor = rawNight * rawNight * (3 - 2 * rawNight);
          timed("gbaProBlocks", () => {
            const disp = buildingDisplayRef.current;
            const proActive = !interiors.inside && !tunnelView && cameraMode === "street" && disp.proBlocks;
            proBlocksLayer.update(fullDetailFocus, proActive, disp.enabledRegions);
            if (proActive) {
              proBlocksLayer.setRoadCorridors?.(renderCity.roads, citySceneRevision);
              if (proExcludedRev !== citySceneRevision) {
                proExcludedRev = citySceneRevision;
                const exclBoxes: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }> = [];
                for (const b of renderCity.buildings) {
                  if (excludeKitBuilding(b) || b.footprint.length < 3) continue;
                  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
                  for (const [bx, bz] of b.footprint) {
                    if (bx < minX) minX = bx;
                    if (bx > maxX) maxX = bx;
                    if (bz < minZ) minZ = bz;
                    if (bz > maxZ) maxZ = bz;
                  }
                  exclBoxes.push({ minX: minX - 0.6, maxX: maxX + 0.6, minZ: minZ - 0.6, maxZ: maxZ + 0.6 });
                }
                proBlocksLayer.setExcludedBuildings?.(exclBoxes, citySceneRevision);
              }
              proBlocksLayer.setNightFactor(nightFactor);
            }
            gbaLandmarks.setNightFactor?.(nightFactor);
          });
          timed("gbaBuildingKit", () => {
            if (!gbaBuildingKit) return;
            const disp = buildingDisplayRef.current;
            // Pro Blocks replace building bodies. The outer chunks still supply street surfaces.
            const coveredByProBlock = disp.proBlocks && proBlocksLayer.hasActiveBlockNear(fullDetailFocus.x, fullDetailFocus.z);
            const showKitBodies = disp.kitBuildings && !coveredByProBlock;
            const anyKitLayer = showKitBodies || disp.rooftopSigns || disp.shopSigns;
            const kitVisible = !interiors.inside && !tunnelView && cameraMode === "street" && (flightStreetDetailReduced ? showKitBodies : anyKitLayer);
            gbaBuildingKit.setVisible(kitVisible);
            gbaBuildingKit.setDisplayOptions({
              showBuildings: showKitBodies,
              showRooftopSigns: !flightStreetDetailReduced && disp.rooftopSigns,
              showShopSigns: !flightStreetDetailReduced && disp.shopSigns,
            });
            if (kitVisible) {
              gbaBuildingKit.update(fullDetailFocus.x, fullDetailFocus.z);
              gbaBuildingKit.setNightFactor(nightFactor);
            }
          });
          timed("shenzhenBackdrop", () => shenzhen?.update(fullDetailFocus, cameraMode === "map" && scene2.getMapZoom() < 0.03, cameraMode === "street"));
        });
        if (vehicle.driving && vehicle.autopilot) {
          autopilotDistRef.current += Math.abs(vehicle.body.speedKmh() / 3.6) * dt;
        }
        careerEvalAcc += dt;
        if (careerEvalAcc >= 1.5) {
          careerEvalAcc = 0;
          const homeSnap = home.snapshot();
          const evalRes = careerLoop.evaluate({
            money: ledger.money,
            ridesCount: loadMeta().week?.prog?.rides ?? 0,
            autopilotMeters: autopilotDistRef.current,
            homeRented: homeSnap.rented,
            furnitureCount: homeSnap.furniture.length,
            civicHonor: socialEthics.snapshot().score,
          });
          const cSig = `${evalRes.state.completedCount}|${evalRes.state.totalCount}|${evalRes.state.currentMilestone?.progressText ?? ""}`;
          if (cSig !== lastCareerUiSig || evalRes.newlyCompleted.length > 0) {
            lastCareerUiSig = cSig;
            setCareerState(evalRes.state);
          }
          for (const done of evalRes.newlyCompleted) {
            ledger.credit(done.rewardYuan);
            socialEthics.recordGoodDeed(5, `完成主线「${done.title}」`);
            setHud((h) => ({ ...h, money: ledger.money, toast: `🏆 主线达成「${done.title}」！奖励 +¥${done.rewardYuan}` }));
          }
        }
        timed("life", () => task.tick());
        // Auto-walk & auto-board metro when player chose "城市地铁" from Public Transit Planner
        const pmw = pendingMetroWalkRef.current;
        if (pmw && !vehicle.driving && !interiors.inside) {
          const dStation = Math.hypot(pmw.fromX - focus.x, pmw.fromZ - focus.z);
          if (dStation <= 48) {
            pendingMetroWalkRef.current = null;
            changeContinuousForward(false);
            if (ledger.money >= pmw.fare) {
              ledger.debit(pmw.fare);
              hourRef.current = (hourRef.current + pmw.etaMin / 60) % 24;
              const meta = loadMeta();
              bump(meta, "rides", 1);
              if (!meta.stamps.includes(pmw.toName)) {
                meta.stamps.push(pmw.toName);
                bump(meta, "stamps", 1);
              }
              saveMeta(meta);
              travelRef.current?.(pmw.toX, pmw.toZ);
              const distAfter = Math.hypot(pmw.target.x - pmw.toX, pmw.target.z - pmw.toZ);
              if (distAfter > 160) {
                setWaypoint({ name: pmw.target.name, x: pmw.target.x, z: pmw.target.z });
                setGuideMode("walk");
              } else {
                setWaypoint(null);
              }
              setHud((h) => ({
                ...h,
                money: ledger.money,
                toast: `🚇 已在「${pmw.fromName}」进站乘车，抵达「${pmw.toName}」（${pmw.summary} · ¥${pmw.fare}）`,
              }));
            } else {
              setHud((h) => ({ ...h, toast: `余额不足 ¥${pmw.fare}，无法进站乘车` }));
            }
          } else if (continuousForwardRef.current) {
            // Gently steer camera yaw toward the metro station entrance while auto-walking
            const targetYaw = Math.atan2(pmw.fromX - focus.x, pmw.fromZ - focus.z);
            scene2.setYaw(targetYaw, false);
          }
        }
        if (job.working && interiors.current?.role !== "office") job.pause();
        timed("wildlife", () => {
          wildlifeFrame++;
          needs.tick(dt / 180, (driving || frameCharacter.speed > 0.3), Boolean(interiors.inside));
          // While driving at street speed, halve tiny ambient wildlife updates to keep frame pacing smooth
          if (!driving || (wildlifeFrame & 1) === 0) {
            const wDt = driving ? dt * 2 : dt;
            pets.update(wDt, interiors.inside ? undefined : focus);
            birds.update(wDt, focus);
            waterfowl?.update(wDt, focus);
            if (!driving || vehicle.body.speedKmh() < 15) insects.update(wDt, focus);
          }
          zoo?.update(dt, focus);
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
          const moved = !scenicMountState && Math.hypot(focus.x - audioProbe.x, focus.z - audioProbe.z) > 0.28;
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
        let builtChunks = 0;
        // Leave time for drawing. Reserve alternating slots during sustained slow
        // frames so both chunk streaming and GPU warmup can still make progress.
        const warmupSlot = backgroundFrame % 5 === 0;
        const highRefresh = scene2.isHighRefresh();
        const slowFrame = frameIntervalMs >= (highRefresh ? 11.5 : driving ? 17 : 22);
        const targetChunkCapMs = highRefresh ? 2.5 : driving ? 3.5 : 8.5;
        const availableChunkTime = Math.max(0, targetChunkCapMs - (performance.now() - frameStartedAt));
        const chunkBudget = slowFrame
          ? (backgroundFrame % (driving ? 8 : 5) === 2 ? 1 : 0)
          : warmupSlot ? 0 : Math.max(backgroundFrame % 6 === 2 ? 1 : 0, availableChunkTime);
        timed("chunks", () => {
          if (!interiors.inside && streamer && !tunnelView && !aerialView) {
            builtChunks = streamer.update(focus, chunkBudget);
          }
          if (passenger) scene2.updateStreetGround(focus, renderCity);
          const covStep = driving ? 32 : 12;
          if (!driving || Math.abs(focus.x - lastCoverageX) >= covStep || Math.abs(focus.z - lastCoverageZ) >= covStep) {
            lastCoverageX = focus.x;
            lastCoverageZ = focus.z;
            greaterBayWorld.setStreetCoverage(focus, !interiors.inside ? streamer : null);
            aerialBackdrop?.setStreetCoverage(focus, streamer);
          }
          if (!driving || backgroundFrame % 4 === 0) {
            metroEntrances.update(focus.x, focus.z, cameraMode === "street" && !interiors.inside);
          }
        });
        // One game hour takes three real minutes. Keep the sun, ambient
        // audio and office shift on the same clock so work can progress
        // while the player remains inside the office.
        scene2.setRideCamera(rideCameraActive ? rideCamera : null);
        scene2.setUnderwater(flight.mode === "scuba_diving");
        timed("render", () => scene2.update(dt, droneCamFocus ?? focus, frameIntervalMs, interiors.inside, driving || !!passenger || !!escortPoseRef.current || !!flight.flightPosition || frameCharacter.moving, aircraftCameraDistance, builtChunks === 0));
        const prevSceneHour = sceneHour;
        sceneHour = scene2.getTimeOfDay();
        // Trigger midnight rollover for ANY forward wrap past 24:00 -> 00:00 (handles both normal speed and 144x time-lapse!)
        if (prevSceneHour - sceneHour > 12) {
          advanceGameDay(1, true);
        }
        hourRef.current = sceneHour;
        const shiftResult = job.update(dt, interiors.current?.role === "office");
        hudAcc += dt;
        if (hudAcc >= 0.25) {
          const tickDt = hudAcc;
          hudAcc = 0;
          if (driving) {
            setHeadlightMode(vehicle.getHeadlightMode?.() ?? "low");
            setWipersOn(vehicle.getWipersOn?.() ?? false);
            setDoorOpen(vehicle.getDoorOpen?.() ?? false);
          }
          // GTA 6 Aim-Threat & Witness 110 Rule: pointing a firearm at nearby civilians makes them panic & flee;
          // sustained gun-pointing (>2.2s) near pedestrians causes a witness to call 110!
          const isHoldingGun = !interiors.inside && !driving && urbanLife.getEquippedWeapon().category === "firearm";
          const nearPed = isHoldingGun && npcs.pedestrianPositions().some((p) => Math.hypot(p.x - focus.x, p.z - focus.z) < (isAimingLocal ? 15 : 8.5));
          const witnessCalled110 = worldBus.recordAimThreat(focus, tickDt, Boolean(isHoldingGun && (isAimingLocal || nearPed)));
          if (witnessCalled110 && nearPed) {
            cityLaw.reportOffense(1, "目击者报警：当街持枪威胁市民", focus);
            setHud((h) => ({ ...h, toast: "📱 目击路人惊恐逃跑并拨打 110 报警：发现持枪威胁市民！" }));
          }
          const liveAmmo = urbanLife.getAmmoState();
          setAmmoUi((prev) =>
            prev.ammo === liveAmmo.ammo && prev.maxAmmo === liveAmmo.maxAmmo && prev.reloading === liveAmmo.reloading
              ? prev
              : { ammo: liveAmmo.ammo, maxAmmo: liveAmmo.maxAmmo, reloading: liveAmmo.reloading },
          );
          const nextCrowd = remoteCrowd?.stats();
          if (nextCrowd) {
            setCrowdStats((prev) =>
              prev.totalPeers === nextCrowd.totalPeers &&
              prev.nearRiggedCount === nextCrowd.nearRiggedCount &&
              prev.gpuInstancedCount === nextCrowd.gpuInstancedCount &&
              prev.gpuVehicleCount === nextCrowd.gpuVehicleCount &&
              prev.adaptiveNearCap === nextCrowd.adaptiveNearCap
                ? prev
                : nextCrowd,
            );
          }
          const nextLaw = cityLaw.snapshot();
          setLawHud((prev) =>
            prev.wantedStars === nextLaw.wantedStars &&
            prev.evadeRemainingSec === nextLaw.evadeRemainingSec &&
            prev.militaryActiveCount === nextLaw.militaryActiveCount &&
            prev.fireActive === nextLaw.fireActive &&
            prev.fireEngineDispatched === nextLaw.fireEngineDispatched &&
            prev.fireRemainingSec === nextLaw.fireRemainingSec &&
            prev.ambulanceActive === nextLaw.ambulanceActive &&
            prev.ambulanceEtaSec === nextLaw.ambulanceEtaSec &&
            prev.patrol110Active === nextLaw.patrol110Active
              ? prev
              : nextLaw,
          );
          mapZoomRef.current = scene2.getMapZoom();
          // Keep top-bar city badge in sync when driving/flying across GBA city boundaries
          // (never overwrite city badge while inside an interior pocket located near world origin!)
          if (!interiors.inside) {
            const liveNearestCity = nearestDestinationForPos(focus.x, focus.z);
            if (regionIdRef.current !== liveNearestCity.id) {
              regionIdRef.current = liveNearestCity.id;
              setRegionId(liveNearestCity.id);
            }
            // Post-stream embedded-building unstuck guard (prevents Macau / narrow-alley invisible wall traps
            // when a regional OSM tile streams in right on top of a freshly teleported player!)
            if (!driving && !passenger && !aviationAndSports.active && !scenicMountState && body &&
                buildingAt(streetBuildings(), { x: focus.x, y: focus.y - PLAYER_HEIGHT / 2 + 0.12, z: focus.z })) {
              const blockedUnstuck = (px: number, pz: number) =>
                Boolean(buildingAt(streetBuildings(), { x: px, y: terrainHeightAt(px, pz) + 0.12, z: pz }, 1.15)) ||
                isInsideTicketBooth(px, pz, 0.45) || isCoastalWater(coastData, px, pz);
              let freed = false;
              for (let r = 2.5; r <= 30 && !freed; r += 2.5) {
                for (let a = 0; a < 12; a++) {
                  const ang = (a / 12) * Math.PI * 2;
                  const cx = focus.x + Math.cos(ang) * r;
                  const cz = focus.z + Math.sin(ang) * r;
                  if (!blockedUnstuck(cx, cz)) {
                    respawnPlayer(cx, cz, terrainHeightAt(cx, cz));
                    freed = true;
                    break;
                  }
                }
              }
            }
          }
          const streetName = interiors.inside ? null : nearbyStreetName(renderCity.roads, focus.x, focus.z);
          const nextPrompt = computePrompt(g, body!.position(), shopDoor, officeDoor, realPlaces, cityVisits);
          const nextCard = computeCard(g, body!.position(), shopDoor, officeDoor, realPlaces, cityVisits);
          const nextSpeed = driving ? Math.round(vehicle.body.speedKmh()) : 0;
          const nextTel = vehicle.autopilotTelemetry();
          const nextMetroEntry = !interiors.inside && !driving && !passenger ? metroEntrances.nearest(focus.x, focus.z) : null;
          const nextObjective = task.objective();
          const nextTimeLeft = task.timeLeftMs();
          const nextInside = interiors.current?.name ?? null;
          const nextHunger = Math.round(needs.hunger);
          const nextEnergy = Math.round(needs.energy);
          const nextMood = Math.round(needs.mood);
          setHud((h) => {
            // Skip full 6900-line React re-render during smooth walking/running/driving
            // when no displayed HUD field has actually changed.
            if (
              !shiftResult.completed &&
              h.money === ledger.money &&
              h.streetName === streetName &&
              h.prompt === nextPrompt &&
              h.card?.title === nextCard?.title &&
              h.card?.sub === nextCard?.sub &&
              h.driving === driving &&
              h.autopilot === (driving && vehicle.autopilot) &&
              h.autopilotLabel === nextTel.modeLabel &&
              h.autopilotRemainingM === nextTel.remainingMeters &&
              Math.round(h.speedKmh) === nextSpeed &&
              h.inside === nextInside &&
              h.vehicleName === vehicle.vehicleName &&
              h.taskState === task.state &&
              h.objective === nextObjective &&
              Math.round(h.hunger) === nextHunger &&
              Math.round(h.energy) === nextEnergy &&
              Math.round(h.mood) === nextMood &&
              h.metroEntry?.station === nextMetroEntry?.station &&
              !pendingBus &&
              !airportBoarding &&
              !metroBoarding
            ) {
              return h;
            }
            return {
              ...h,
              money: ledger.money,
              streetName,
              metroEntry: nextMetroEntry,
              till: shop.till,
              objective: nextObjective,
              timeLeftMs: nextTimeLeft,
              taskState: task.state,
              prompt: nextPrompt,
              card: nextCard,
              driving,
              autopilot: driving && vehicle.autopilot,
              autopilotLabel: nextTel.modeLabel,
              autopilotRemainingM: nextTel.remainingMeters,
              speedKmh: nextSpeed,
              inside: nextInside,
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
              hunger: nextHunger,
              energy: nextEnergy,
              mood: nextMood,
              ...(shiftResult.completed ? { toast: shiftResult.pay ? `下班了 · 工资 +¥${shiftResult.pay}` : "班次完成 · 正在结算工资" } : {}),
            };
          });
        }
        perfAcc += dt;
        if (perfAcc >= 0.25) {
          perfAcc = 0;
          lastPhaseMs = { ...phaseMaxMs };
          for (const key of Object.keys(phaseMaxMs)) delete phaseMaxMs[key];
          const chunkStats = streamer?.stats();
          const frameStats = scene2.stats(perfHud.element.style.display !== "none");
          if (streetFpsRef.current) streetFpsRef.current.value = Math.round(frameStats.fps) + " FPS";
          if (atlasFpsRef.current) atlasFpsRef.current.value = Math.round(frameStats.fps) + " FPS";
          perfHud.sample({
            ...frameStats, phaseMs: lastPhaseMs,
            ...(import.meta.env.DEV ? {
              debugPosition: driving ? vehicle.body.position() : (body?.position() ?? null),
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
        ...(import.meta.env.DEV ? { debugScene: scene, cameraYaw: scene2.getCameraYaw, setYaw: (y: number) => scene2.setYaw(y, true), doors: () => enterables.map((def) => ({ id: def.id, name: def.name, role: def.role, door: def.door, normal: def.normal })) } : {}),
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
            waterfowl: waterfowl?.count ?? 0,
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
        if (wastedTimer) window.clearInterval(wastedTimer);
        if (bleedDecayTimer) window.clearTimeout(bleedDecayTimer);
        window.removeEventListener("pagehide", onPageHide);
        window.removeEventListener("keydown", onKeyDown);
        window.removeEventListener("pointerdown", wakeSound);
        window.removeEventListener("pointerdown", onCanvasPointerDown);
        window.removeEventListener("pointerup", onCanvasPointerUp);
        window.removeEventListener("contextmenu", onCanvasContextMenu);
        document.removeEventListener("visibilitychange", onVisibilityChange);
        undergroundToggleRef.current = () => {};
        cancelAnimationFrame(raf);
        fullTileApplyGeneration++;
        if (fullTileApplyRaf) cancelAnimationFrame(fullTileApplyRaf);
        aviationAndSports.dispose();
        character?.dispose();
        vehicle.dispose();
        traffic.dispose();
        roadNav?.dispose();
        aerial.dispose();
        waterfowl?.dispose();
        insects.dispose();
        zoo?.dispose();
        streetscape.dispose();
        mappedSigns.dispose();
        amenities.dispose();
        airport?.dispose();
        elevatedRoads.dispose();
        streamedGroundCover?.dispose();
        tidewaterMeadow.dispose();
        streamedStreetBarriers?.dispose();
        worldProps.dispose();
        streamedWorldProps?.dispose();
        npcs.dispose();
        pets.dispose();
        birds.dispose();
        interiors.dispose();
        market?.dispose();
        urbanLife.dispose();
        cityLaw.dispose();
        vehicleDamage.dispose();
        worldBus.clear();
        streetMicroEcology.dispose();
        constructionZones.dispose();
        scenicAttractions.dispose();
        scenicPhysicalWorld.dispose();
        livingDiorama.dispose();
        metroEntrances.dispose();
        placeSigns.dispose();
        gbaLandmarks.dispose();
        gbaBuildingKit?.dispose();
        gbaBuildingKit = null;
        proBlocksLayer.dispose();
        shenzhen?.dispose();
        fullCityTiles?.dispose();
        undergroundLayer.dispose();
        actor?.dispose();
        remoteCrowd?.dispose();
        remoteCrowd = null;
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
    speakNpcLine(game.npcs, talk.npc.id, res.reply, talk.npc.name, regionIdRef.current);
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

  const isCrossBorderRoute = (from: GbaRegionId, to: GbaRegionId): boolean => {
    if (from === to) return false;
    return from === "hk" || to === "hk" || from === "mo" || to === "mo";
  };

  const resolveBorderPortName = (from: GbaRegionId, to: GbaRegionId): string => {
    if ((from === "hk" && to === "mo") || (from === "mo" && to === "hk")) {
      return "港珠澳大桥口岸 · 港澳联检大厅";
    }
    if (from === "mo" || to === "mo") {
      return "拱北 / 横琴口岸 · 珠澳一地两检大厅";
    }
    if (from === "sz" || to === "sz") {
      return "深圳湾 / 福田口岸 · 深港联检大厅";
    }
    return "香港西九龙站 · 一地两检口岸大厅";
  };

  const finishBorderCrossing = (cross: NonNullable<typeof borderCrossing>) => {
    if (borderCrossingTimerRef.current !== null) {
      window.clearTimeout(borderCrossingTimerRef.current);
      borderCrossingTimerRef.current = null;
    }
    const game = gameRef.current;
    if (game?.interiors?.inside) game.interiors.exit();
    setBorderCrossing(null);
    regionIdRef.current = cross.toRegion;
    setRegionId(cross.toRegion);
    travelRef.current?.(cross.toX, cross.toZ);
    setWaypoint(null);
    sfx("chime");
    const stampText = cross.toRegion === "hk"
      ? "香港入境电子签注"
      : cross.toRegion === "mo"
        ? "澳门入境电子签注"
        : "内地入境自助核验";
    setHud((h) => ({
      ...h,
      money: game?.ledger.money ?? h.money,
      toast: `🛂 ${stampText}放行成功！欢迎抵达【${cross.toName}】`,
    }));
  };

  const performBorderScan = (cross: NonNullable<typeof borderCrossing>) => {
    if (cross.stage === "scanning" || cross.stage === "cleared") return;
    sfx("chime");
    const scanningState = { ...cross, stage: "scanning" as const };
    setBorderCrossing(scanningState);
    setHud((h) => ({ ...h, toast: `🪪 正在核验电子港澳通行证与人脸指纹（${cross.portName}）…` }));
    if (borderCrossingTimerRef.current !== null) window.clearTimeout(borderCrossingTimerRef.current);
    borderCrossingTimerRef.current = window.setTimeout(() => {
      sfx("chime");
      setBorderCrossing((prev) => (prev ? { ...prev, stage: "cleared" } : null));
      borderCrossingTimerRef.current = window.setTimeout(() => {
        finishBorderCrossing(scanningState);
      }, 650);
    }, 950);
  };

  const beginBorderCrossing = (
    fromRegion: GbaRegionId,
    destination: { id: GbaRegionId; name: string; x: number; z: number },
  ): boolean => {
    const game = gameRef.current;
    if (!game?.interiors || !game.character) return false;
    const portName = resolveBorderPortName(fromRegion, destination.id);
    const directionLabel = `${GBA_REGION_NAMES[fromRegion]} → ${GBA_REGION_NAMES[destination.id]}`;
    const pos = game.character.position;
    if (game.vehicle?.driving) {
      game.vehicle.setAutopilot(false);
      game.vehicle.exit();
    }
    const entered = game.interiors.enterDefinition({
      id: `border-crossing:${fromRegion}:${destination.id}`,
      name: portName,
      role: "lobby",
      layout: "borderPort",
      door: { x: pos.x, y: 0, z: pos.z },
      normal: { x: 0, z: 1 },
      size: { w: 18, d: 14, h: 4.5 },
    });
    if (!entered) return false;
    game.teleportTo?.(entered.x, entered.z, entered.y);
    game.scene?.setYaw?.(0, true);
    setBorderCrossing({
      fromRegion,
      toRegion: destination.id,
      toName: destination.name,
      toX: destination.x,
      toZ: destination.z,
      portName,
      directionLabel,
      stage: "enter_hall",
    });
    setHud((h) => ({
      ...h,
      toast: `🛂 已进入【${portName}】，请按 [E] 或点击上方按钮刷港澳通行证自助过关！`,
    }));
    return true;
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
    if (isCrossBorderRoute(regionId, destination.id)) {
      if (destination.fare > 0) game.ledger.debit(destination.fare);
      if (beginBorderCrossing(regionId, destination)) return;
    }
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
    // If clicking a playable scenic landmark's arrival card, open the real Ticket Booth & Queue Lobby
    // so the player clearly sees the ticket price, VIP Fast-Pass, Annual Pass, and turnstile queue!
    if (kind === "visit") {
      const label = `${spot.name} ${spot.action}`;
      if (/摩天轮|欢乐港湾|广州塔|过山车|欢乐谷|长隆|海洋公园|世界之窗|剧场|水舞间|梧桐山|白云山|罗浮山|西樵山|银瓶山|五桂山|圭峰山|鼎湖山|太平山|缆车|索道|大梅沙|浴场|浅水湾|巽寮湾|情侣路|游船|游轮|画舫|维港|珠江夜游|西湖|七星岩|钓鱼|深圳湾|松山湖|澳门旅游塔|笨猪跳/.test(label)) {
        setScenicSnap(
          game.scenicAttractions?.snapshot() ?? {
            rideMode: "none",
            entryPhase: "none",
            heldTicket: null,
            queueAheadCount: 0,
            rideSpeedKmh: 0,
            rideAltitudeM: 0,
            hikeProgressPct: 0,
            hikePeakName: "",
            hikeSummitReached: false,
            hikeSlopeDeg: 0,
            hikeFreeRoam: false,
            fishingPhase: "idle",
            activeLifeAction: null,
            tipsyLevel: 0,
          },
        );
        const matchedSpec = (() => {
          const all = ALL_GBA_SCENIC_SPOTS;
          if (/摩天轮|欢乐港湾/.test(label)) return all.find((s) => s.id === "sz_bay_glory") ?? null;
          if (/世界之窗/.test(label)) return all.find((s) => s.id === "sz_world_window" || s.actionKind === "world_outdoor") ?? null;
          if (/欢乐谷|过山车/.test(label)) return all.find((s) => s.actionKind === "coaster") ?? null;
          if (/莲花山/.test(label)) return all.find((s) => s.id === "sz_lianhuashan") ?? null;
          if (/梧桐山/.test(label)) return all.find((s) => s.id === "sz_wutong_sunrise") ?? null;
          if (/迪士尼/.test(label)) return all.find((s) => s.actionKind === "disneyland") ?? null;
          if (/澳门旅游塔|笨猪跳/.test(label)) return all.find((s) => s.actionKind === "bungee_drop") ?? null;
          if (/深圳湾|游轮|游船/.test(label)) return all.find((s) => s.actionKind === "yacht" || s.actionKind === "speedboat") ?? null;
          return all.find((s) => s.name.includes(spot.name.slice(0, 3)) || spot.name.includes(s.name.slice(0, 3))) ?? null;
        })();
        setScenicInitialSpot(matchedSpec);
        setScenicModalOpen(true);
        setCitySpot(null);
        setHud((h) => ({ ...h, toast: `🎟️ 已抵达「${spot.name}」售票大厅，请确认当前景区门票后入园！` }));
        return;
      }
    }
    if (kind === "visit" && spot.cost > 0 && !annualPassOwned && game.ledger.money < spot.cost) {
      setHud((h) => ({ ...h, toast: `门票 ¥${spot.cost}，余额不足` }));
      return;
    }
    const effectiveCost = kind === "visit" && annualPassOwned ? 0 : spot.cost;
    const paid = kind === "visit"
      ? playVisit(game.ledger, game.needs, effectiveCost, spot.mood)
      : kind === "gig"
        ? playGig(game.ledger, game.needs)
        : kind === "shift"
          ? playShift(game.ledger, game.needs, spot.workPay, spot.workEnergy)
          : playMeal(game.ledger, game.needs, spot.eat);
    if (!paid.ok) {
      setHud((h) => ({ ...h, toast: paid.error ?? "做不成" }));
      return;
    }

    // Best-effort server atlas receipt (never blocks the player from enjoying the spot!)
    if (kind === "visit") {
      void recordLegacyAtlasVisit(spot.name).catch(() => {});
    }

    const toast = kind === "visit"
      ? (effectiveCost > 0 ? `${spot.action} · ¥${effectiveCost}` : spot.action)
      : kind === "gig"
        ? `${spot.gig} · ¥${GIG_PAY}`
        : kind === "shift"
          ? `${spot.workName}上一班 · ¥${spot.workPay}`
          : `吃了一顿 · ¥${MEAL_COST}`;
    syncNeeds(toast);
    setCitySpot(null);
  };

  const normalizeMountainGatePlace = (place: MapDestination): MapDestination => {
    if (regionId !== "sz") return place;
    const SZ_ORIGIN = { lat: 22.54875, lon: 113.9515 };
    if (/梧桐山/.test(place.name) && !/大门|山脚|登山口/.test(place.name)) {
      const [gx, gz] = latLonToEnu(22.5892, 114.1972, SZ_ORIGIN);
      return { name: "梧桐山北大门（望桐路山脚入口）", x: gx, z: gz };
    }
    if (/莲花山/.test(place.name) && !/大门|山脚|登山口|地铁|站/.test(place.name)) {
      const [gx, gz] = latLonToEnu(22.5484, 114.0585, SZ_ORIGIN);
      return { name: "莲花山公园南大门（红荔路入口）", x: gx, z: gz };
    }
    return place;
  };

  const startCarpoolPickup = () => {
    const game = gameRef.current;
    if (!game?.vehicle?.driving) {
      setHud((h) => ({ ...h, toast: "请先上车再开启顺风车听单" }));
      return;
    }
    if (carpoolRide || carpoolOffer) return;
    const riders = [
      { passengerName: "阿杰", role: "南山程序员", fare: 36, targetDistM: 1200 },
      { passengerName: "小琳", role: "福田设计师", fare: 44, targetDistM: 1600 },
      { passengerName: "阿豪", role: "罗湖咖啡师", fare: 52, targetDistM: 2000 },
      { passengerName: "思琪", role: "前海金融分析师", fare: 38, targetDistM: 1400 },
    ];
    const pick = riders[Math.floor(Math.random() * riders.length)]!;
    setCarpoolOffer(pick);
    setHud((h) => ({
      ...h,
      toast: `🔔 顺风车新单：${pick.passengerName}（${pick.role}）请求顺路搭车，请确认是否允许上车`,
    }));
  };

  const acceptCarpoolOffer = () => {
    if (!carpoolOffer) return;
    const pick = carpoolOffer;
    setCarpoolOffer(null);
    setCarpoolRide({
      ...pick,
      drivenM: 0,
      lastX: livePose.x,
      lastZ: livePose.z,
    });
    setHud((h) => ({
      ...h,
      toast: `✅ 已允许「${pick.passengerName}」上车 · 沿途行驶 ${(pick.targetDistM / 1000).toFixed(1)} km 即可送达获 ¥${pick.fare}`,
    }));
  };

  const declineCarpoolOffer = () => {
    if (!carpoolOffer) return;
    const name = carpoolOffer.passengerName;
    setCarpoolOffer(null);
    setHud((h) => ({ ...h, toast: `已婉拒「${name}」的顺风车请求` }));
  };

  const locateMapPlace = (rawPlace: MapDestination) => {
    const place = normalizeMountainGatePlace(rawPlace);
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

  const onStowVehicle = () => {
    const game = gameRef.current;
    if (!game?.vehicle) return;
    game.vehicle.stow?.();
    setVehicleMenuOpen(false);
    setDockExpanded(false);
    setHud((h) => ({ ...h, toast: "🅿️ 座驾已收回车库（物理与模型已清除），需要时在「选豪车」中随时召唤！" }));
  };

  const onSelectVehicle = (name: string) => {
    const game = gameRef.current;
    if (!game?.vehicle) return;
    if (game.interiors?.inside) {
      setHud((h) => ({ ...h, toast: "请先走出建筑，再选择交通工具" }));
      return;
    }
    const selected = game.vehicle.selectType(name);
    game.resetVehicleDamage?.();
    if (!selected) {
      setHud((h) => ({ ...h, toast: game.vehicle?.driving ? "先下车再更换交通工具" : "附近没有足够空间停车，走到开阔处再试" }));
      return;
    }
    setHud((h) => ({ ...h, vehicleName: selected, meshKind: "loading", toast: `已将${selected}停在你附近 · 按 F / E 上车` }));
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

  // Auto-dismiss HUD toast notifications after 3.2s so no toast ever gets stuck
  useEffect(() => {
    if (!hud.toast) return;
    const timer = window.setTimeout(() => {
      setHud((h) => (h.toast === hud.toast ? { ...h, toast: null } : h));
    }, 3200);
    return () => window.clearTimeout(timer);
  }, [hud.toast]);

  // Custom key rebinding capture listener
  useEffect(() => {
    if (!rebindingAction) return;
    const onCapture = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape") {
        setRebindingAction(null);
        return;
      }
      if (["Control", "Alt", "Meta", "Shift"].includes(event.key)) return;
      const updated = setKeyBinding(rebindingAction, event.key);
      setKeyBindings(updated);
      setRebindingAction(null);
    };
    window.addEventListener("keydown", onCapture, true);
    return () => window.removeEventListener("keydown", onCapture, true);
  }, [rebindingAction]);

  // Every world2 dialog uses the same dismiss behavior. Escape closes the
  // active dialog layer(s), including scene-triggered shop/home/place panels,
  // so keyboard users are not trapped in a popup that only has a mouse close.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (!(
        storeAccountOpen || legacyPanel || navOpen || controlsOpen || keybindsOpen || vehicleMenuOpen || weaponMenuOpen || emergencyOpen ||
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
      setKeybindsOpen(false);
      setRebindingAction(null);
      setWeaponMenuOpen(false);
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
  }, [storeAccountOpen, legacyPanel, navOpen, controlsOpen, keybindsOpen, vehicleMenuOpen, weaponMenuOpen, emergencyOpen, cityTransitOpen, metroMapOpen, placesMapOpen, musicOpen, liveMusicOpen, placeSpot, citySpot, homeOpen, shopOpen, talk, airportService, busPicker, ferryPicker, metroLiftPicker]);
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

  const applyDioramaPatch = (patch: Partial<DioramaConfig> | ((prev: DioramaConfig) => DioramaConfig)) => {
    setDioramaConfig((prev) => {
      const next = typeof patch === "function" ? patch(prev) : { ...prev, ...patch };
      gameRef.current?.livingDiorama?.setConfig(next);
      return next;
    });
  };

  const toggleDioramaSandbox = () => {
    const scene = gameRef.current?.scene;
    const nextActive = !dioramaConfig.dioramaActive;
    applyDioramaPatch({ dioramaActive: nextActive });
    if (nextActive) {
      if (!mapView) mapToggleRef.current();
      scene?.setMapTilt?.(0.62, -0.58);
      scene?.setMapZoom(1.18);
      setHud((h) => ({ ...h, toast: "🏝️ 已开启 3D 微缩动态沙盘视角 · 无人车/公交/游船与海雾实时流转" }));
    } else {
      scene?.setMapTilt?.(0.035, 0);
      if (mapView) returnToPlayerRef.current();
      setHud((h) => ({ ...h, toast: "🚶 已返回第一现场街景视角" }));
    }
  };

  return (
    <div style={{ position: "fixed", inset: 0, background: "#0b0f14", color: "var(--text)", fontFamily: "system-ui, sans-serif", overflow: "hidden" }}>
      <div ref={containerRef} style={{ position: "absolute", inset: 0 }} />
      {!mapView && showTouchStick && <World2Stick stick={stickRef} continuous={continuousForward} onToggle={() => changeContinuousForward(!continuousForwardRef.current)} />}
      {jailState && (
        <div
          style={{
            position: "fixed",
            top: 64,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 98,
            width: "min(440px, 92vw)",
            borderRadius: 16,
            padding: "14px 18px",
            background: "linear-gradient(135deg, rgba(15,23,42,0.95), rgba(30,27,75,0.95))",
            border: "1.5px solid rgba(248,113,113,0.7)",
            boxShadow: "0 18px 48px rgba(0,0,0,0.6)",
            color: "#f8fafc",
            fontFamily: "system-ui, -apple-system, 'PingFang SC', sans-serif",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: "#fca5a5" }}>
              ⛓️ 湾区公安分局 · 拘留看守所 ({`${"★".repeat(jailState.stars)}`})
            </div>
            <div style={{ fontSize: 16, fontWeight: 900, color: "#facc15" }}>
              ⏳ {jailState.remainingSec}s
            </div>
          </div>
          <div style={{ fontSize: 12, color: "#cbd5e1", marginTop: 4 }}>
            {jailState.confiscatedCount > 0
              ? `🔫 已依法收缴 ${jailState.confiscatedCount} 件涉案枪械与弹药 · 羁押服刑期间禁止离开牢房`
              : "🔒 羁押服刑期间禁止离开拘留室 · 刑满自动解除手铐释放"}
          </div>
          <div style={{ height: 6, borderRadius: 99, background: "rgba(15,23,42,0.8)", margin: "9px 0 11px", overflow: "hidden" }}>
            <div
              style={{
                height: "100%",
                width: `${Math.max(0, Math.min(100, ((jailState.totalSec - jailState.remainingSec) / Math.max(1, jailState.totalSec)) * 100))}%`,
                background: "linear-gradient(90deg, #ef4444, #f59e0b)",
                transition: "width 0.5s linear",
              }}
            />
          </div>
          {jailState.stars <= 2 && hud.money >= jailState.bailAmount ? (
            <button
              type="button"
              onClick={() => {
                const game = gameRef.current;
                if (!game || !game.ledger.debit(jailState.bailAmount)) return;
                if (jailTimerRef.current !== null) {
                  window.clearInterval(jailTimerRef.current);
                  jailTimerRef.current = null;
                }
                game.playerActor?.group.getObjectByName("player-arrest-cuffs")?.removeFromParent();
                game.playerActor?.setWeaponPosture?.("none", false);
                const outDoor = game.interiors?.exit();
                if (outDoor) game.teleportTo?.(outDoor.x, outDoor.z);
                setJailState(null);
                sfx("chime");
                setHud((h) => ({
                  ...h,
                  money: game.ledger.money,
                  toast: `💰 已足额缴纳保释金 ¥${jailState.bailAmount} 办理取保候审并离开公安分局`,
                }));
              }}
              style={{
                width: "100%",
                padding: "8px 12px",
                borderRadius: 10,
                border: "1px solid rgba(56,189,248,0.65)",
                background: "rgba(14,165,233,0.28)",
                color: "#e0f2fe",
                fontSize: 13,
                fontWeight: 800,
                cursor: "pointer",
              }}
            >
              💰 足额缴纳保释金 ¥{jailState.bailAmount} 提前释放
            </button>
          ) : (
            <div
              style={{
                padding: "7px 10px",
                borderRadius: 10,
                background: "rgba(127,29,29,0.45)",
                border: "1px solid rgba(248,113,113,0.35)",
                fontSize: 12,
                color: "#fecaca",
                textAlign: "center",
                fontWeight: 700,
              }}
            >
              {jailState.stars >= 3
                ? "🚫 重罪羁押（3★ 及以上）不予保释，请等待刑满释放"
                : `🚫 余额不足 ¥${jailState.bailAmount}（当前 ¥${hud.money}）无法保释，必须服刑满释放`}
            </div>
          )}
        </div>
      )}
      {interiorDirectoryOpen && (
        <InteriorDirectoryModal
          currentLayout={gameRef.current?.interiors?.current?.layout ?? null}
          onOpenHomeDesigner={() => setHomeDesignerOpen(true)}
          onEnter={(item: InteriorShowcaseItem) => {
            const game = gameRef.current;
            if (!game?.interiors) return;
            const curPos = game.character?.position() ?? { x: 0, y: 0, z: 0 };
            if (game.interiors.inside) {
              const out = game.interiors.exit();
              if (out) game.respawnPlayer?.(out.x, out.z);
            }
            const doorPos = game.character?.position() ?? curPos;
            const spawn = game.interiors.enterDefinition({
              id: `showcase:${item.layout}`,
              name: item.name,
              role: item.category === "commerce" ? "shop" : "lobby",
              layout: item.layout,
              door: { x: doorPos.x, y: 0, z: doorPos.z },
              normal: { x: 0, z: 1 },
              size: item.size,
            });
            if (spawn) {
              game.respawnPlayer?.(spawn.x, spawn.z, spawn.y);
              setHud((h) => ({ ...h, inside: item.name, toast: `${item.emoji} 已步入 3D 室内：${item.name}（走向门口按 [E] 或点按钮可返回街面）` }));
            }
          }}
          onExit={() => {
            const game = gameRef.current;
            if (!game?.interiors?.inside) return;
            const out = game.interiors.exit();
            if (out) {
              saveLastSpawnMode("outdoor");
              game.respawnPlayer?.(out.x, out.z);
              setHud((h) => ({ ...h, inside: null, toast: "🚪 已走出室内回到街面" }));
            }
          }}
          onClose={() => setInteriorDirectoryOpen(false)}
        />
      )}
      {homeDesignerOpen && (
        <HomeDesignerModal
          initialBlueprint={homeBlueprint}
          onBuildAndEnter={(nextBp) => {
            saveHomeBlueprint(nextBp);
            setHomeBlueprint(nextBp);
            setHomeDesignerOpen(false);
            const game = gameRef.current;
            if (!game?.interiors) return;
            const curPos = game.character?.position() ?? { x: 0, y: 0, z: 0 };
            if (game.interiors.inside) {
              const out = game.interiors.exit();
              if (out) game.respawnPlayer?.(out.x, out.z);
            }
            const doorPos = game.character?.position() ?? curPos;
            const tpl = HOME_FLOORPLANS[nextBp.floorplanId];
            const st = HOME_STYLE_PRESETS[nextBp.styleId];
            const roomName = `我的家 · ${tpl.name} (${st.name})`;
            const spawn = game.interiors.enterDefinition({
              id: `custom-home:${nextBp.floorplanId}:${Date.now()}`,
              name: roomName,
              role: "home",
              customHomeBlueprint: nextBp,
              door: { x: doorPos.x, y: 0, z: doorPos.z },
              normal: { x: 0, z: 1 },
              size: { w: tpl.w, d: tpl.d, h: tpl.h },
            });
            if (spawn) {
              saveLastSpawnMode("home");
              game.respawnPlayer?.(spawn.x, spawn.z, spawn.y);
              sfx("chime");
              setHud((h) => ({
                ...h,
                inside: roomName,
                toast: `🏡 已按你的平面图搭建并入住【${roomName}】（${nextBp.items.length} 件实景 PBR 家具）！`,
              }));
            }
          }}
          onClose={() => setHomeDesignerOpen(false)}
        />
      )}
      {characterStudioOpen && (
        <CharacterStudioModal
          value={heroCustom}
          onChange={(next) => {
            setHeroCustom(next);
            setHeroVariant(next.variant);
            const effective = customizationWithCareerOverlay(next, activeLifePathId, playerProfile.wearCareerUniform);
            saveCharacterCustomization(next);
            void gameRef.current?.applyHeroCustomization?.(effective);
          }}
          profile={playerProfile}
          onProfileChange={(nextProfile) => {
            setPlayerProfile(nextProfile);
            savePlayerProfile(nextProfile);
            gameRef.current?.npcs?.setPlayerName(nextProfile.name);
            if (nextProfile.wearCareerUniform !== playerProfile.wearCareerUniform) {
              const effective = customizationWithCareerOverlay(heroCustom, activeLifePathId, nextProfile.wearCareerUniform);
              void gameRef.current?.applyHeroCustomization?.(effective);
            }
          }}
          activeLifePathId={activeLifePathId}
          onSelectLifePath={(nextId) => {
            setActiveLifePathId(nextId);
            void gameRef.current?.applyHeroIdentity?.(nextId);
            const lp = GBA_LIFE_PATHS.find((p) => p.id === nextId);
            if (lp) setHud((h) => ({ ...h, toast: `${lp.emoji} 已切换身份：${lp.title}（保留你的捏脸与身材）` }));
          }}
          mode={characterStudioMode}
          onCompleteCreate={() => {
            const finalized: PlayerProfile = { ...playerProfile, created: true };
            setPlayerProfile(finalized);
            savePlayerProfile(finalized);
            gameRef.current?.npcs?.setPlayerName(finalized.name);
            setCharacterStudioMode("profile");
            setCharacterStudioOpen(false);
            setHud((h) => ({ ...h, toast: `✨ 欢迎来到大湾区，${finalized.name}！随时可点击「🪪 个人档案」修改资料与造型` }));
          }}
          onClose={() => {
            if (!playerProfile.created) {
              const finalized: PlayerProfile = { ...playerProfile, created: true };
              setPlayerProfile(finalized);
              savePlayerProfile(finalized);
            }
            setCharacterStudioMode("profile");
            setCharacterStudioOpen(false);
            setHud((h) => ({ ...h, toast: `🪪 ${playerProfile.name} 的个人档案与 3D 造型已保存！` }));
          }}
        />
      )}
      {/* Physical 3D Ticket Stub & Live Entry Progress HUD (Ticket Booth -> Queue -> Turnstile -> Board) */}
      {playerStance !== "stand" && !hud.driving && (
        <div
          style={{
            position: "fixed",
            left: "50%",
            bottom: 52,
            transform: "translateX(-50%)",
            zIndex: 91,
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "5px 12px",
            borderRadius: 999,
            background: "rgba(15,23,42,0.86)",
            border: "1px solid rgba(56,189,248,0.55)",
            color: "#e0f2fe",
            fontSize: 12,
            fontWeight: 700,
          }}
        >
          <span>{playerStance === "crouch" ? "🧎 下蹲潜行中" : "🦎 匍匐爬行中"}</span>
          <button
            type="button"
            onClick={() => gameRef.current?.character?.setStance?.("stand")}
            style={{ padding: "2px 8px", borderRadius: 999, border: "none", background: "#38bdf8", color: "#0f172a", fontSize: 11, fontWeight: 800, cursor: "pointer" }}
          >
            起身 [Space]
          </button>
          {playerStance === "crouch" && (
            <button
              type="button"
              onClick={() => gameRef.current?.character?.setStance?.("prone")}
              style={{ padding: "2px 8px", borderRadius: 999, border: "none", background: "rgba(255,255,255,0.14)", color: "#fff", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
            >
              匍匐 [Z]
            </button>
          )}
        </div>
      )}
      {nearbyTicketSpot && !scenicModalOpen && scenicSnap.rideMode === "none" && scenicSnap.entryPhase === "none" && (
        <button
          type="button"
          onClick={() => {
            setScenicInitialSpot(nearbyTicketSpot);
            setScenicModalOpen(true);
          }}
          style={{
            position: "fixed",
            left: "50%",
            bottom: 92,
            transform: "translateX(-50%)",
            zIndex: 92,
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "9px 18px",
            borderRadius: 999,
            border: "1.5px solid rgba(250,204,21,0.85)",
            background: "linear-gradient(135deg, rgba(15,23,42,0.92), rgba(30,41,59,0.92))",
            boxShadow: "0 10px 28px rgba(0,0,0,0.5)",
            color: "#fef08a",
            fontSize: 13,
            fontWeight: 800,
            cursor: "pointer",
            whiteSpace: "nowrap",
          }}
        >
          <span>🎫</span>
          <span>购买「{nearbyTicketSpot.name}」门票</span>
          <span style={{ padding: "2px 7px", borderRadius: 6, background: "#facc15", color: "#0f172a", fontSize: 11, fontWeight: 900 }}>
            E
          </span>
        </button>
      )}
      {scenicSnap.entryPhase !== "none" && scenicSnap.heldTicket && (
        <div
          style={{
            position: "fixed",
            top: 64,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 66,
            display: "flex",
            alignItems: "center",
            gap: 12,
            padding: "10px 16px",
            borderRadius: 16,
            background: "linear-gradient(135deg, rgba(15,23,42,0.95), rgba(30,41,59,0.92))",
            border: `1.5px solid ${scenicSnap.heldTicket.verified ? "#22c55e" : "#facc15"}`,
            boxShadow: "0 12px 32px rgba(0,0,0,0.48)",
            color: "#f8fafc",
            fontSize: 12,
            }}
        >
          <div
            style={{
              padding: "6px 10px",
              borderRadius: 10,
              background: scenicSnap.heldTicket.methodLabel.includes("美团")
                ? "linear-gradient(135deg, #facc15, #f59e0b)"
                : scenicSnap.heldTicket.methodLabel.includes("微信")
                  ? "linear-gradient(135deg, #22c55e, #16a34a)"
                  : "linear-gradient(135deg, #38bdf8, #0284c7)",
              color: scenicSnap.heldTicket.methodLabel.includes("美团") ? "#0f172a" : "#ffffff",
              fontWeight: 900,
              textAlign: "center",
              lineHeight: 1.25,
            }}
          >
            <div>🎫 实体门票（手持）</div>
            <div style={{ fontSize: 10, opacity: 0.9 }}>{scenicSnap.heldTicket.methodLabel} · ¥{scenicSnap.heldTicket.price}</div>
          </div>
          <div>
            <div style={{ fontWeight: 800, fontSize: 13 }}>
              {scenicSnap.entryPhase === "booth"
                ? "🏛️ 1/3 售票厅已出票 · 你正手持实体门票离开窗口…"
                : scenicSnap.entryPhase === "queue"
                  ? scenicSnap.heldTicket.useVip
                    ? "⚡ 2/3 VIP 优速通道免排队 · 正在前往验票闸机…"
                    : `🚶 2/3 护栏通道排队中 · 前方 ${scenicSnap.queueAheadCount} 位游客…`
                  : scenicSnap.entryPhase === "boarding"
                    ? "✅ 验票通过 · 正前往登乘区…"
                      : scenicSnap.heldTicket.verified
                      ? "✅ 3/3 滴！验票通过 · 闸机绿灯放行，正在入园！"
                      : "📡 3/3 自动验票闸机 · 正在扫码核销门票…"}
            </div>
            <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 2, fontFamily: "monospace" }}>
              {scenicSnap.heldTicket.attractionName} · 核销码 {scenicSnap.heldTicket.verifyCode} ·{" "}
              <span style={{ color: scenicSnap.heldTicket.verified ? "#4ade80" : "#fde047", fontWeight: 700 }}>
                {scenicSnap.heldTicket.verified ? "已核销放行" : "待闸机核销"}
              </span>
            </div>
          </div>
        </div>
      )}
      {(scenicSnap.rideMode !== "none" || scenicSnap.fishingPhase !== "idle" || wowTouring) && (
        <div
          style={{
            position: "fixed",
            top: 52,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 94,
            display: "flex",
            alignItems: "center",
            gap: 8,
            minHeight: 34,
            padding: "0 12px",
            borderRadius: 999,
            background: "rgba(10,16,26,0.78)",
            border: "1px solid rgba(56,189,248,0.45)",
            boxShadow: "0 4px 14px rgba(0,0,0,0.28)",
            color: "#f8fafc",
            fontSize: 12,
            fontWeight: 700,
            whiteSpace: "nowrap",
          }}
        >
          {(scenicSnap.rideMode === "coaster" ||
            scenicSnap.rideMode === "ferris" ||
            scenicSnap.rideMode === "cruise" ||
            scenicSnap.rideMode === "cable_car" ||
            scenicSnap.rideMode === "disneyland") && (
            <div style={{ display: "flex", alignItems: "center", gap: 3, padding: "2px 4px", borderRadius: 999, background: "rgba(255,255,255,0.08)" }}>
              {[0.5, 1, 1.5, 2].map((spd) => {
                const active = Math.abs((scenicSnap.rideSpeedScale ?? 1) - spd) < 0.05;
                return (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => {
                      gameRef.current?.scenicAttractions?.setRideSpeedScale?.(spd);
                      setScenicSnap((s) => ({ ...s, rideSpeedScale: spd }));
                    }}
                    style={{
                      padding: "2px 6px",
                      borderRadius: 999,
                      border: "none",
                      background: active ? "#38bdf8" : "transparent",
                      color: active ? "#0f172a" : "#cbd5e1",
                      fontSize: 11,
                      fontWeight: 800,
                      cursor: "pointer",
                    }}
                  >
                    {spd}×
                  </button>
                );
              })}
            </div>
          )}
          {scenicSnap.rideMode === "coaster" && (
            <>
              <span>🎢 {scenicSnap.heldTicket?.attractionName ?? "欢乐谷过山车"} · {scenicSnap.rideSpeedKmh} km/h · 高度 {scenicSnap.rideAltitudeM}m</span>
              <button
                type="button"
                onClick={() => {
                  const ret = gameRef.current?.scenicAttractions?.stopRide();
                  if (ret) gameRef.current?.teleportTo?.(ret.x, ret.z);
                  setScenicSnap((s) => ({ ...s, rideMode: "none" }));
                  setHud((h) => ({ ...h, toast: "🎢 已安全下车离开过山车月台！" }));
                }}
                style={{ padding: "4px 10px", borderRadius: 999, border: "none", background: "#ef4444", color: "#fff", fontWeight: 800, cursor: "pointer" }}
              >
                🚪 下车
              </button>
            </>
          )}
          {scenicSnap.rideMode === "disneyland" && (
            <>
              <span>🏰 香港迪士尼乐园 · 奇妙梦想城堡 & 灰姑娘旋转木马</span>
              <button
                type="button"
                onClick={() => {
                  const ret = gameRef.current?.scenicAttractions?.stopRide();
                  if (ret) gameRef.current?.teleportTo?.(ret.x, ret.z);
                  setScenicSnap((s) => ({ ...s, rideMode: "none", entryPhase: "none", heldTicket: null }));
                  setHud((h) => ({ ...h, toast: "🏰 已离开迪士尼城堡旋转木马广场！" }));
                }}
                style={{ padding: "4px 10px", borderRadius: 999, border: "none", background: "#ec4899", color: "#fff", fontWeight: 800, cursor: "pointer" }}
              >
                🚪 离园
              </button>
            </>
          )}
          {scenicSnap.rideMode === "cruise" && (
            <>
              <span>
                🚢 {scenicSnap.hikePeakName || "湾区之星号豪华游轮"} ·{" "}
                {scenicSnap.cruisePhase === "boarding"
                  ? "登船收梯"
                  : scenicSnap.cruisePhase === "weigh_anchor"
                    ? "起锚离港"
                    : scenicSnap.cruisePhase === "anchored"
                      ? "⚓ 抛锚观景"
                      : scenicSnap.cruisePhase === "docking"
                        ? "返港靠岸"
                        : `航行 ${scenicSnap.rideSpeedKmh} 节`}
              </span>
              <button
                type="button"
                disabled={scenicSnap.cruisePhase !== "sailing" && scenicSnap.cruisePhase !== "anchored"}
                onClick={() => {
                  const res = gameRef.current?.scenicAttractions?.toggleCruiseAnchor?.();
                  if (res) {
                    setScenicSnap(gameRef.current!.scenicAttractions!.snapshot());
                    sfx("chime");
                    setHud((h) => ({ ...h, toast: res.toast }));
                  }
                }}
                style={{ padding: "4px 9px", borderRadius: 999, border: "none", background: scenicSnap.cruisePhase === "anchored" ? "#16a34a" : "#d97706", color: "#fff", fontWeight: 800, cursor: "pointer" }}
              >
                {scenicSnap.cruisePhase === "anchored" ? "⛵ 起锚航行" : "⚓ 抛锚观景"}
              </button>
              <button
                type="button"
                onClick={() => {
                  const res = gameRef.current?.scenicAttractions?.toggleCruiseDeckView?.();
                  if (res) {
                    setScenicSnap(gameRef.current!.scenicAttractions!.snapshot());
                    sfx("chime");
                    setHud((h) => ({ ...h, toast: res.toast }));
                  }
                }}
                style={{ padding: "4px 9px", borderRadius: 999, border: "none", background: "#7c3aed", color: "#fff", fontWeight: 800, cursor: "pointer" }}
              >
                {scenicSnap.cruiseDeckView === "cabin" ? "🌅 上甲板" : "🛋️ 进舱内"}
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextNight = !scenicSnap.cruiseNightLights;
                  gameRef.current?.scenicAttractions?.setCruiseNightLights?.(nextNight);
                  setScenicSnap(gameRef.current!.scenicAttractions!.snapshot());
                  sfx("chime");
                  setHud((h) => ({ ...h, toast: nextNight ? "🌙 已开启游轮全船夜景灯光（甲板彩灯 + 舱内暖光 + 探照灯）！" : "☀️ 已切换为日间海湾航行！" }));
                }}
                style={{ padding: "4px 9px", borderRadius: 999, border: "none", background: scenicSnap.cruiseNightLights ? "#f59e0b" : "#1e293b", color: "#fff", fontWeight: 800, cursor: "pointer" }}
              >
                {scenicSnap.cruiseNightLights ? "☀️ 日间" : "🌙 夜航灯光"}
              </button>
              <button
                type="button"
                onClick={() => {
                  const ret = gameRef.current?.scenicAttractions?.stopRide();
                  if (ret) gameRef.current?.teleportTo?.(ret.x, ret.z);
                  setScenicSnap((s) => ({ ...s, rideMode: "none", entryPhase: "none", heldTicket: null }));
                  setHud((h) => ({ ...h, toast: "已结束航程，返回登船码头。" }));
                }}
                style={{ padding: "4px 10px", borderRadius: 999, border: "none", background: "#0284c7", color: "#fff", fontWeight: 800, cursor: "pointer" }}
              >
                🚪 结束航程
              </button>
            </>
          )}
          {scenicSnap.rideMode === "ferris" && (
            <>
              <span>🎡 {scenicSnap.heldTicket?.attractionName ?? "湾区之光摩天轮"} · 全景轿厢 · 高度 {scenicSnap.rideAltitudeM}m</span>
              <button
                type="button"
                onClick={() => {
                  const ret = gameRef.current?.scenicAttractions?.stopRide();
                  if (ret) gameRef.current?.teleportTo?.(ret.x, ret.z);
                  setScenicSnap((s) => ({ ...s, rideMode: "none", entryPhase: "none", heldTicket: null }));
                  setHud((h) => ({ ...h, toast: "🎡 已走出摩天轮全景座舱，来到欢乐港湾出口广场！" }));
                }}
                style={{ padding: "4px 10px", borderRadius: 999, border: "none", background: "#0ea5e9", color: "#fff", fontWeight: 800, cursor: "pointer" }}
              >
                🚪 下舱
              </button>
            </>
          )}
          {scenicSnap.rideMode === "hiking" && (
            <>
              <span>
                {scenicSnap.hikeSummitReached
                  ? `🌅 已登顶「${scenicSnap.hikePeakName}」 · 海拔 ${scenicSnap.rideAltitudeM}m`
                  : `🏔️ ${scenicSnap.hikeFreeRoam ? "WASD自由徒步" : "跟路登顶"}「${scenicSnap.hikePeakName}」 · 海拔 ${scenicSnap.rideAltitudeM}m (${scenicSnap.hikeProgressPct}%) · 坡度 ${scenicSnap.hikeSlopeDeg}°${scenicSnap.hikeSlopeDeg >= 32 ? " 🧗攀爬" : scenicSnap.hikeSlopeDeg >= 15 ? " ⛰️上坡" : ""}`}
              </span>
              <button
                type="button"
                onClick={() => {
                  const next = !scenicSnap.hikeFreeRoam;
                  gameRef.current?.scenicAttractions?.setHikeFreeRoam?.(next);
                  setScenicSnap((s) => ({ ...s, hikeFreeRoam: next }));
                  setHud((h) => ({ ...h, toast: next ? "🥾 已切换自由徒步：WASD 随意走石阶或爬野坡！" : "🧭 已恢复自动沿登山步道登顶！" }));
                }}
                style={{ padding: "4px 9px", borderRadius: 999, border: "1px solid rgba(148,163,184,0.45)", background: "rgba(30,41,59,0.85)", color: "#e2e8f0", fontWeight: 700, cursor: "pointer" }}
              >
                {scenicSnap.hikeFreeRoam ? "🧭 自动登顶" : "🥾 自由走"}
              </button>
              <button
                type="button"
                onClick={() => {
                  const act = gameRef.current?.playerActor;
                  act?.setSelfiePose?.(true);
                  window.setTimeout(() => act?.setSelfiePose?.(false), 2600);
                  setHud((h) => ({ ...h, toast: `📸 举起手机拍下「${scenicSnap.hikePeakName} · ${scenicSnap.rideAltitudeM}m」绝美山海大片！` }));
                }}
                style={{ padding: "4px 9px", borderRadius: 999, border: "none", background: "#0ea5e9", color: "#fff", fontWeight: 800, cursor: "pointer" }}
              >
                📸 举机拍照
              </button>
              <button
                type="button"
                onClick={() => {
                  const ret = gameRef.current?.scenicAttractions?.stopRide();
                  if (ret) gameRef.current?.teleportTo?.(ret.x, ret.z);
                  gameRef.current?.playerActor?.setSlopeGrade?.(0);
                  setScenicSnap((s) => ({ ...s, rideMode: "none" }));
                  setHud((h) => ({ ...h, toast: "🚶 已安全下山返回城区！" }));
                }}
                style={{ padding: "4px 10px", borderRadius: 999, border: "none", background: "#f97316", color: "#fff", fontWeight: 800, cursor: "pointer" }}
              >
                🚶 下山
              </button>
            </>
          )}
          {scenicSnap.rideMode === "cable_car" && (
            <>
              <span>
                {scenicSnap.hikeSummitReached
                  ? `🚠 缆车已抵「${scenicSnap.hikePeakName}」山顶 · 海拔 ${scenicSnap.rideAltitudeM}m`
                  : `🚠 正在乘坐高山缆车/复古电车 · 海拔 ${scenicSnap.rideAltitudeM}m (${scenicSnap.hikeProgressPct}%)`}
              </span>
              <button
                type="button"
                onClick={() => {
                  const ret = gameRef.current?.scenicAttractions?.stopRide();
                  if (ret) gameRef.current?.teleportTo?.(ret.x, ret.z);
                  setScenicSnap((s) => ({ ...s, rideMode: "none" }));
                  setHud((h) => ({ ...h, toast: "🚠 已乘缆车返回山下！" }));
                }}
                style={{ padding: "4px 10px", borderRadius: 999, border: "none", background: "#8b5cf6", color: "#fff", fontWeight: 800, cursor: "pointer" }}
              >
                🚪 下缆车
              </button>
            </>
          )}
          {scenicSnap.rideMode === "bungee" && (
            <>
              <span>
                🪂 {scenicSnap.hikePeakName} ·{" "}
                {scenicSnap.bungeeState === "ready"
                  ? `已就位 ${scenicSnap.rideAltitudeM}m 高空跳台`
                  : `速降 ${scenicSnap.rideSpeedKmh} km/h · 高度 ${scenicSnap.rideAltitudeM}m`}
              </span>
              {scenicSnap.bungeeState === "ready" && (
                <button
                  type="button"
                  onClick={() => {
                    const res = gameRef.current?.scenicAttractions?.triggerBungeeJump?.();
                    if (res?.ok) {
                      setScenicSnap(gameRef.current!.scenicAttractions!.snapshot());
                      sfx("chime");
                      setHud((h) => ({ ...h, toast: res.toast }));
                    }
                  }}
                  style={{ padding: "5px 14px", borderRadius: 999, border: "none", background: "linear-gradient(90deg,#f97316,#ef4444)", color: "#fff", fontWeight: 900, cursor: "pointer", boxShadow: "0 0 12px rgba(249,115,22,0.75)" }}
                >
                  🪂 纵身一跃！[空格]
                </button>
              )}
              {scenicSnap.bungeeState === "done" && (
                <button
                  type="button"
                  onClick={() => {
                    const res = gameRef.current?.scenicAttractions?.resetBungeeLedge?.();
                    if (res) {
                      setScenicSnap(gameRef.current!.scenicAttractions!.snapshot());
                      sfx("chime");
                      setHud((h) => ({ ...h, toast: res.toast }));
                    }
                  }}
                  style={{ padding: "4px 10px", borderRadius: 999, border: "none", background: "#f59e0b", color: "#fff", fontWeight: 800, cursor: "pointer" }}
                >
                  🔄 再跳一次
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const ret = gameRef.current?.scenicAttractions?.stopRide();
                  if (ret) gameRef.current?.teleportTo?.(ret.x, ret.z);
                  setScenicSnap((s) => ({ ...s, rideMode: "none" }));
                  setHud((h) => ({ ...h, toast: "🏅 已安全解开安全绳返回观光塔底！" }));
                }}
                style={{ padding: "4px 10px", borderRadius: 999, border: "none", background: "#475569", color: "#fff", fontWeight: 800, cursor: "pointer" }}
              >
                🚪 结束挑战
              </button>
            </>
          )}
          {(scenicSnap.rideMode === "world_plaza" || wowTouring) && (
            <>
              <button
                type="button"
                onClick={() => setWowBarExpanded((open) => !open)}
                title={wowBarExpanded ? "收起世界之窗工具栏" : "展开拍照、录像与相册"}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "2px 6px",
                  borderRadius: 999,
                  border: "none",
                  background: "transparent",
                  color: "#f8fafc",
                  fontWeight: 800,
                  cursor: "pointer",
                }}
              >
                <span>🗼 {photoFraming ? (photoSelfie ? "自拍中" : "取景中") : "世界之窗"}</span>
                <span style={{ opacity: 0.78, fontSize: 11 }}>{wowBarExpanded ? "▴" : "▾"}</span>
              </button>
              {wowBarExpanded && (
                <>
                  {!photoFraming && (
                    <>
                      <button
                        type="button"
                        onClick={enterPhotoFraming}
                        style={{ padding: "4px 10px", borderRadius: 999, border: "none", background: "#f8fafc", color: "#0f172a", fontWeight: 800, cursor: "pointer" }}
                      >
                        📸 取景
                      </button>
                      <button
                        type="button"
                        onClick={toggleParkRecording}
                        style={{ padding: "4px 10px", borderRadius: 999, border: "none", background: "#7f1d1d", color: "#fff", fontWeight: 800, cursor: "pointer" }}
                      >
                        🎬 录像
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setParkAlbumOpen((open) => !open)}
                    style={{ padding: "4px 10px", borderRadius: 999, border: "none", background: "#0f766e", color: "#fff", fontWeight: 800, cursor: "pointer" }}
                  >
                    🖼️ 相册 {parkPhotos.length + parkClips.length}
                  </button>
                  {scenicSnap.rideMode === "world_plaza" && (
                    <button
                      type="button"
                      onClick={() => {
                        const ret = gameRef.current?.scenicAttractions?.stopRide();
                        if (ret) gameRef.current?.teleportTo?.(ret.x, ret.z);
                        setScenicSnap((s) => ({ ...s, rideMode: "none", entryPhase: "none", heldTicket: null }));
                        setWowBarExpanded(false);
                        setHud((h) => ({ ...h, toast: "🗼 已离开世界之窗园区" }));
                      }}
                      style={{ padding: "4px 10px", borderRadius: 999, border: "none", background: "#d97706", color: "#fff", fontWeight: 800, cursor: "pointer" }}
                    >
                      🚪 离园
                    </button>
                  )}
                </>
              )}
            </>
          )}
          {scenicSnap.rideMode === "fireworks" && (
            <>
              <span>🎆 正在观赏「{scenicSnap.hikePeakName}」3D 漫天烟花盛典</span>
              <button
                type="button"
                onClick={() => {
                  const res = gameRef.current?.scenicAttractions?.launchCustomFirework?.("gold");
                  if (res) {
                    gameRef.current?.needs.enjoy(0, 6);
                    sfx("chime");
                    setHud((h) => ({ ...h, mood: gameRef.current!.needs.mood, toast: res.toast }));
                  }
                }}
                style={{ padding: "4px 10px", borderRadius: 999, border: "none", background: "linear-gradient(90deg,#f59e0b,#f97316)", color: "#fff", fontWeight: 800, cursor: "pointer" }}
              >
                🎆 发射金色烟花 [空格]
              </button>
              <button
                type="button"
                onClick={() => {
                  const res = gameRef.current?.scenicAttractions?.launchCustomFirework?.("rainbow");
                  if (res) {
                    gameRef.current?.needs.enjoy(0, 6);
                    sfx("chime");
                    setHud((h) => ({ ...h, mood: gameRef.current!.needs.mood, toast: res.toast }));
                  }
                }}
                style={{ padding: "4px 10px", borderRadius: 999, border: "none", background: "linear-gradient(90deg,#ec4899,#06b6d4)", color: "#fff", fontWeight: 800, cursor: "pointer" }}
              >
                🌈 七彩礼花
              </button>
              <button
                type="button"
                onClick={() => {
                  const ret = gameRef.current?.scenicAttractions?.stopRide();
                  if (ret) gameRef.current?.teleportTo?.(ret.x, ret.z);
                  setScenicSnap((s) => ({ ...s, rideMode: "none" }));
                  setHud((h) => ({ ...h, toast: "🎆 烟花秀太震撼啦！已离开观赏广场" }));
                }}
                style={{ padding: "4px 10px", borderRadius: 999, border: "none", background: "#a855f7", color: "#fff", fontWeight: 800, cursor: "pointer" }}
              >
                🚪 离开广场
              </button>
            </>
          )}
          {scenicSnap.rideMode === "swimming" && (
            <>
              <span>
                {scenicSnap.swimActivity === "sunbathe"
                  ? "☀️ 躺椅日光浴中 · 心情体力持续恢复"
                  : `🏊 畅游中 (${scenicSnap.swimDistanceM ?? 0}m) · WASD 自由划水`}
              </span>
              {scenicSnap.swimActivity !== "sunbathe" && (
                <div style={{ display: "inline-flex", gap: 4 }}>
                  {(
                    [
                      { id: "freestyle", label: "自由泳" },
                      { id: "breaststroke", label: "蛙泳" },
                      { id: "backstroke", label: "仰泳" },
                    ] as const
                  ).map((st) => {
                    const activeStroke = (scenicSnap.swimStroke ?? "freestyle") === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          const res = gameRef.current?.scenicAttractions?.setSwimStroke?.(st.id);
                          setScenicSnap(gameRef.current!.scenicAttractions!.snapshot());
                          if (res?.toast) setHud((h) => ({ ...h, toast: res.toast }));
                        }}
                        style={{
                          padding: "3px 8px",
                          borderRadius: 999,
                          border: activeStroke ? "1px solid #38bdf8" : "1px solid rgba(255,255,255,0.22)",
                          background: activeStroke ? "#0284c7" : "rgba(15,23,42,0.7)",
                          color: "#fff",
                          fontSize: 11.5,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {st.label}
                      </button>
                    );
                  })}
                  <div style={{ borderTop: "1px solid rgba(148,163,184,0.2)", marginTop: 2, paddingTop: 4 }}>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !ultraBloomOn;
                        setUltraBloomOn(next);
                        gameRef.current?.scene2?.setBloomStrength?.(next ? 0.24 : 0);
                        setHud((h) => ({ ...h, toast: next ? "✨ 已开启电影泛光 Bloom（拍照/夜景大片模式）" : "⚡ 已关闭电影泛光 Bloom · 恢复满血 90–120 FPS！" }));
                      }}
                      style={{
                        width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8,
                        padding: "7px 10px", borderRadius: 8, textAlign: "left", cursor: "pointer",
                        border: ultraBloomOn ? "1px solid rgba(250,204,21,0.65)" : "1px solid rgba(148,163,184,0.22)",
                        background: ultraBloomOn ? "rgba(250,204,21,0.16)" : "rgba(255,255,255,0.04)",
                        color: "#f8fafc",
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 12, fontWeight: 800 }}>✨ 电影泛光 Bloom</div>
                        <div style={{ fontSize: 10, color: "#94a3b8", marginTop: 1 }}>默认关保高帧 · 拍照可开</div>
                      </div>
                      <span style={{ fontSize: 11, fontWeight: 800, color: ultraBloomOn ? "#facc15" : "#64748b" }}>
                        {ultraBloomOn ? "开" : "关"}
                      </span>
                    </button>
                  </div>
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  const game = gameRef.current;
                  if (!game?.scenicAttractions) return;
                  const nextAct = scenicSnap.swimActivity === "sunbathe" ? "swim" : "sunbathe";
                  const res = game.scenicAttractions.setSwimActivity?.(nextAct);
                  if (res?.targetPos) game.teleportTo?.(res.targetPos.x, res.targetPos.z);
                  if (nextAct === "sunbathe") {
                    game.needs.enjoy(0, 18);
                    game.needs.rest();
                    // Also count sunbathing toward Step 3 completion!
                    const cur = activeUniqueScenicRef.current;
                    if (cur && !cur.doneSteps.includes("s3")) {
                      game.scenicPhysicalWorld?.markStepCompleted("s3");
                    }
                  }
                  sfx("chime");
                  setScenicSnap(game.scenicAttractions.snapshot());
                  setHud((h) => ({
                    ...h,
                    mood: game.needs.mood,
                    energy: game.needs.energy,
                    toast: res?.toast ?? (nextAct === "sunbathe" ? "☀️ 已躺上躺椅晒太阳！" : "🏊 已重新下水游泳！"),
                  }));
                }}
                style={{
                  padding: "4px 10px",
                  borderRadius: 999,
                  border: "none",
                  background: scenicSnap.swimActivity === "sunbathe" ? "#0284c7" : "#f59e0b",
                  color: "#fff",
                  fontWeight: 800,
                  cursor: "pointer",
                }}
              >
                {scenicSnap.swimActivity === "sunbathe" ? "🏊 下水游泳" : "☀️ 躺椅晒太阳"}
              </button>
              <button
                type="button"
                onClick={() => {
                  const ret = gameRef.current?.scenicAttractions?.stopRide();
                  if (ret) gameRef.current?.teleportTo?.(ret.x, ret.z);
                  setScenicSnap((s) => ({ ...s, rideMode: "none" }));
                  setHud((h) => ({ ...h, toast: "🏖️ 已游回岸边上岸！" }));
                }}
                style={{ padding: "4px 10px", borderRadius: 999, border: "none", background: "#06b6d4", color: "#fff", fontWeight: 800, cursor: "pointer" }}
              >
                🏖️ 上岸
              </button>
            </>
          )}
          {scenicSnap.fishingPhase !== "idle" && (
            <>
              <span>
                {scenicSnap.fishingPhase === "bite" ? "🔥 大鱼咬钩啦！快提竿！" : "🎣 正在滨水垂钓，等待鱼儿咬钩…"}
              </span>
              <button
                type="button"
                onClick={() => {
                  const game = gameRef.current;
                  if (!game?.scenicAttractions) return;
                  const res = game.scenicAttractions.reelFishingLine();
                  if (res.caught && res.reward) {
                    game.ledger.credit(res.reward);
                    game.needs.enjoy(0, 18);
                  }
                  setScenicSnap(game.scenicAttractions.snapshot());
                  setHud((h) => ({ ...h, money: game.ledger.money, mood: game.needs.mood, toast: res.message }));
                }}
                style={{
                  padding: "5px 12px",
                  borderRadius: 999,
                  border: "none",
                  background: scenicSnap.fishingPhase === "bite" ? "#22c55e" : "#eab308",
                  color: "#0f172a",
                  fontWeight: 900,
                  cursor: "pointer",
                }}
              >
                🎣 提竿收线 [空格]
              </button>
              <button
                type="button"
                onClick={() => {
                  gameRef.current?.scenicAttractions?.stopFishing();
                  setScenicSnap((s) => ({ ...s, fishingPhase: "idle" }));
                }}
                style={{ padding: "4px 9px", borderRadius: 999, border: "1px solid rgba(255,255,255,0.25)", background: "transparent", color: "#cbd5e1", cursor: "pointer" }}
              >
                ✕ 收竿
              </button>
            </>
          )}
        </div>
      )}
      {ticketQueueState && (
        <div
          style={{
            position: "fixed",
            top: 66,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 97,
            width: "min(420px, 92vw)",
            borderRadius: 15,
            padding: "12px 16px",
            background: "linear-gradient(135deg, rgba(15,23,42,0.95), rgba(14,116,144,0.92))",
            border: "1.5px solid rgba(56,189,248,0.7)",
            boxShadow: "0 16px 40px rgba(0,0,0,0.52)",
            color: "#f8fafc",
            fontFamily: "system-ui, -apple-system, 'PingFang SC', sans-serif",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontWeight: 800, fontSize: 14 }}>
            <span>🎟️ {ticketQueueState.spec.emoji} {ticketQueueState.spec.name} · 闸机排队检票</span>
            <span style={{ color: "#fde047" }}>⏳ {ticketQueueState.remainingSec}s</span>
          </div>
          <div style={{ fontSize: 12, color: "#cbd5e1", marginTop: 4 }}>
            前方排队约 {Math.max(1, Math.round((ticketQueueState.peopleAhead * ticketQueueState.remainingSec) / Math.max(1, ticketQueueState.totalSec)))} 人 · 正在依次扫码验票入园…
          </div>
          <div style={{ height: 6, borderRadius: 99, background: "rgba(15,23,42,0.75)", marginTop: 8, overflow: "hidden" }}>
            <div
              style={{
                height: "100%",
                width: `${Math.max(5, Math.min(100, ((ticketQueueState.totalSec - ticketQueueState.remainingSec) / Math.max(1, ticketQueueState.totalSec)) * 100))}%`,
                background: "linear-gradient(90deg, #38bdf8, #4ade80)",
                transition: "width 0.5s linear",
              }}
            />
          </div>
        </div>
      )}
      {avSnap.mode !== "none" && (() => {
        const meta = AVIATION_SPORT_CATALOG.find((c) => c.id === avSnap.mode);
        const isFlight =
      avSnap.mode === "airplane" ||
      avSnap.mode === "helicopter" ||
      avSnap.mode === "flying_car" ||
      avSnap.mode === "drone" ||
      avSnap.mode === "hot_air_balloon" ||
      avSnap.mode === "paraglider";
        const position = avSnap.flightPosition;
        const coordinates = position ? enuToLatLon(position.x, position.z, GBA_ORIGIN) : null;
        const bearing = position ? (Math.round(180 - position.yaw * 180 / Math.PI) % 360 + 360) % 360 : 0;
        const direction = ["北", "东北", "东", "东南", "南", "西南", "西", "西北"][Math.round(bearing / 45) % 8];
        return (
          <div
            style={{
              position: "fixed",
              top: 52,
              left: "50%",
              transform: "translateX(-50%)",
              zIndex: 106,
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "center",
              maxWidth: "calc(100vw - 24px)",
              width: "max-content",
              alignItems: "center",
              gap: 10,
              padding: "7px 14px",
              borderRadius: 999,
              background: "rgba(15, 23, 42, 0.90)",
              border: "1px solid rgba(56,189,248,0.65)",
              color: "#f8fafc",
              fontSize: 12.5,
              fontWeight: 700,
              boxShadow: "0 8px 26px rgba(0,0,0,0.48)",
              backdropFilter: "blur(8px)",
              whiteSpace: "nowrap",
            }}
          >
            <span>
              {meta?.emoji} {meta?.name}
              {isFlight
                ? ` · 离地 ${avSnap.altitudeM} m · ${avSnap.speedKmh} km/h`
                : avSnap.mode === "basketball" || avSnap.mode === "football"
                  ? ` · 比分 ${avSnap.score}:${avSnap.aiScore ?? 0}${avSnap.combo > 1 ? ` (x${avSnap.combo})` : ""}`
                  : ` · 得分 ${avSnap.score}${avSnap.combo > 1 ? ` (x${avSnap.combo})` : ""}`}
            </span>
            {coordinates && (
              <button
                type="button"
                aria-label="在地图查看飞行位置"
                onClick={() => openAtlas("streets")}
                style={{
                  padding: "4px 10px", borderRadius: 999, border: "1px solid rgba(125,211,252,0.5)",
                  background: "#1e293b", color: "#f8fafc", cursor: "pointer",
                }}
              >定位 · {direction} {bearing}° · {coordinates[0].toFixed(4)}, {coordinates[1].toFixed(4)}</button>
            )}
            {avSnap.mode === "helicopter" && <span>WASD · 周期变距杆</span>}
            {avSnap.mode === "helicopter" && ([
              ["yawLeft", "↶ 左脚蹬 · Q / ←"],
              ["yawRight", "↷ 右脚蹬 · E / →"],
            ] as const).map(([control, label]) => (
              <button
                key={control}
                type="button"
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture(event.pointerId);
                  avKeysRef.current.add(control);
                }}
                onLostPointerCapture={() => avKeysRef.current.delete(control)}
                style={{
                  touchAction: "none", padding: "4px 10px", borderRadius: 999,
                  border: "1px solid rgba(125,211,252,0.5)", background: "#1e293b",
                  color: "#f8fafc", cursor: "pointer",
                }}
              >{label}</button>
            ))}
            {isFlight && (
              <button
                type="button"
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture(event.pointerId);
                  avKeysRef.current.add("ascend");
                }}
                onLostPointerCapture={() => avKeysRef.current.delete("ascend")}
                style={{
                  touchAction: "none", padding: "4px 10px", borderRadius: 999, border: "1px solid rgba(125,211,252,0.58)",
                  background: "#075985", color: "#f8fafc", fontWeight: 800, cursor: "pointer",
                }}
              >↑ 上升 · 空格</button>
            )}
            {avSnap.mode === "camping" && (
              <>
                <button type="button" onClick={(event) => {
                  event.currentTarget.blur();
                  const toast = gameRef.current?.interactCamping?.();
                  setCampTentZipped(Boolean(gameRef.current?.aviationAndSports?.isCampTentZipped?.()));
                  if (toast) setHud((h) => ({ ...h, toast }));
                }} style={{ padding: "4px 10px", borderRadius: 8, border: "1px solid #64748b", background: "#172436", color: "#fff" }}>
                  帐篷 / 座椅 E
                </button>
                <button type="button" onClick={(event) => {
                  event.currentTarget.blur();
                  const res = gameRef.current?.toggleCampBed?.();
                  if (res) {
                    setCampBedLying(res.lying);
                    setHud((h) => ({ ...h, toast: res.toast }));
                  }
                }} style={{
                  padding: "4px 10px", borderRadius: 8,
                  border: campBedLying ? "1px solid #38bdf8" : "1px solid #64748b",
                  background: campBedLying ? "#0c4a6e" : "#172436", color: "#fff",
                }}>
                  {campBedLying ? "🚶 掀被起身 L" : "🛏️ 躺下盖被子 L"}
                </button>
                <button type="button" onClick={(event) => {
                  event.currentTarget.blur();
                  const res = gameRef.current?.toggleCampZipper?.();
                  if (res) {
                    setCampTentZipped(res.zipped);
                    setHud((h) => ({ ...h, toast: res.toast }));
                  }
                }} style={{
                  padding: "4px 10px", borderRadius: 8,
                  border: campTentZipped ? "1px solid #f59e0b" : "1px solid #64748b",
                  background: campTentZipped ? "#78350f" : "#172436", color: "#fff",
                }}>
                  {campTentZipped ? "拉开拉链 Z" : "拉上拉链 Z"}
                </button>
                {(avSnap.campTableItems?.length ?? 0) > 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      const game = gameRef.current;
                      if (!game?.aviationAndSports) return;
                      game.sitAtCampTable?.();
                      const res = game.aviationAndSports.consumeCampFood?.();
                      if (res?.ok) {
                        game.needs.enjoy(res.energy ?? 16, res.mood ?? 10);
                        setAvSnap(game.aviationAndSports.snapshot());
                        setHud((h) => ({ ...h, energy: game.needs.energy, mood: game.needs.mood, toast: res.toast }));
                      }
                    }}
                    style={{
                      padding: "4px 10px", borderRadius: 8, cursor: "pointer", fontSize: 12, fontWeight: 800,
                      border: "1px solid #34d399", background: "#065f46", color: "#ecfdf5",
                    }}
                  >
                    😋 开吃/喝 ({avSnap.campTableItems!.length})
                  </button>
                )}
                <div style={{ position: "relative" }}>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setCampBbqMenuOpen((v) => !v);
                    }}
                    style={{
                      padding: "4px 10px", borderRadius: 8, cursor: "pointer", fontSize: 12, fontWeight: 700,
                      border: campBbqMenuOpen ? "1px solid #fb923c" : "1px solid #64748b",
                      background: campBbqMenuOpen ? "#9a3412" : "#172436", color: "#ffedd5",
                    }}
                  >
                    🍖 烧烤点单 {campBbqMenuOpen ? "▴" : "▾"}
                  </button>
                  {campBbqMenuOpen && (
                    <div
                      role="group"
                      aria-label="烧烤摊选购"
                      style={{
                        position: "absolute", top: "calc(100% + 6px)", right: 0, zIndex: 60,
                        width: 280, padding: 9, borderRadius: 12,
                        background: "rgba(15,23,42,0.96)", border: "1px solid rgba(251,146,60,0.5)",
                        boxShadow: "0 10px 28px rgba(0,0,0,0.5)",
                        display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5,
                      }}
                    >
                      <div style={{ gridColumn: "1 / -1", display: "flex", justifyContent: "space-between", fontSize: 11, color: "#fdba74", fontWeight: 800 }}>
                        <span>🔥 花钱买单端上餐桌</span>
                        <span style={{ color: "#fde047" }}>💰 ¥{Math.round(hud.money)}</span>
                      </div>
                      {(avSnap.campTableItems?.length ?? 0) > 0 && (
                        <div style={{ gridColumn: "1 / -1", display: "flex", flexDirection: "column", gap: 4, padding: "5px 6px", borderRadius: 8, background: "rgba(6,78,59,0.45)", border: "1px solid rgba(52,211,153,0.4)" }}>
                          <div style={{ fontSize: 10.5, color: "#a7f3d0", fontWeight: 800 }}>
                            🍽️ 桌上有 {avSnap.campTableItems!.length}/6 份（点击坐下吃/喝掉）：
                          </div>
                          <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                            {avSnap.campTableItems!.map((ti) => (
                              <button
                                type="button"
                                key={ti.slotIdx}
                                onClick={(e) => {
                                  e.currentTarget.blur();
                                  const game = gameRef.current;
                                  if (!game?.aviationAndSports) return;
                                  game.sitAtCampTable?.();
                                  const res = game.aviationAndSports.consumeCampFood?.(ti.slotIdx);
                                  if (res?.ok) {
                                    game.needs.enjoy(res.energy ?? 16, res.mood ?? 10);
                                    setAvSnap(game.aviationAndSports.snapshot());
                                    setCampBbqMenuOpen(false);
                                    setHud((h) => ({ ...h, energy: game.needs.energy, mood: game.needs.mood, toast: res.toast }));
                                  }
                                }}
                                style={{
                                  padding: "3px 7px", borderRadius: 6, cursor: "pointer", fontSize: 11, fontWeight: 700,
                                  border: "1px solid #34d399", background: "#065f46", color: "#ecfdf5",
                                }}
                              >
                                {ti.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                      {([
                        { id: "lamb", label: "🍢 羊肉串", price: 18, energy: 18, mood: 10 },
                        { id: "steak", label: "🥩 和牛牛排", price: 48, energy: 34, mood: 18 },
                        { id: "oyster", label: "🦪 炭烤生蚝", price: 28, energy: 22, mood: 14 },
                        { id: "wings", label: "🍗 蜜汁鸡翅", price: 22, energy: 20, mood: 12 },
                        { id: "prawn", label: "🦐 蒜蓉大虾", price: 32, energy: 24, mood: 14 },
                        { id: "corn", label: "🌽 奶油玉米", price: 12, energy: 14, mood: 8 },
                        { id: "mushroom", label: "🍄 烤杏鲍菇", price: 10, energy: 12, mood: 8 },
                        { id: "beer", label: "🍺 精酿啤酒", price: 16, energy: 8, mood: 18 },
                      ] as const).map((item) => (
                        <button
                          type="button"
                          key={item.id}
                          onClick={(e) => {
                            e.currentTarget.blur();
                            const game = gameRef.current;
                            if (!game?.aviationAndSports) return;
                            if (game.ledger.money < item.price) {
                              setHud((h) => ({ ...h, toast: `💸 余额不足 ¥${item.price}，买不起「${item.label}」啦！` }));
                              return;
                            }
                            const res = game.aviationAndSports.serveCampFood?.({
                              foodId: item.id,
                              label: item.label,
                              energy: item.energy,
                              mood: item.mood,
                            });
                            if (!res?.ok) {
                              if (res?.toast) setHud((h) => ({ ...h, toast: res.toast }));
                              return;
                            }
                            game.ledger.debit(item.price, `露营烧烤 · ${item.label}`);
                            setAvSnap(game.aviationAndSports.snapshot());
                            setHud((h) => ({
                              ...h,
                              money: game.ledger.money,
                              toast: `${res.toast}（已支付 ¥${item.price}）`,
                            }));
                          }}
                          style={{
                            padding: "5px 7px", borderRadius: 7, cursor: "pointer", fontSize: 11, fontWeight: 700,
                            border: "1px solid rgba(251,146,60,0.4)", background: "rgba(124,45,18,0.55)", color: "#ffedd5",
                            textAlign: "left",
                          }}
                        >
                          {item.label} ¥{item.price}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
            {avSnap.mode === "scuba_diving" && avSnap.spearfishing && (() => {
              const sf = avSnap.spearfishing;
              return (
                <>
                  <span style={{ padding: "3px 8px", borderRadius: 8, background: "rgba(14,116,144,0.55)", border: "1px solid rgba(56,189,248,0.45)", color: "#e0f2fe", fontSize: 11.5, fontWeight: 800 }}>
                    🫧 O₂ {sf.oxygenPct}% · 深 {sf.depthM}m · 🐟 {sf.grouperCaught + sf.fishCaught} · 🦞 {sf.lobsterCaught} · 🦀 {sf.crabCaught}{sf.pearlsFound > 0 ? ` · 🦪 ${sf.pearlsFound}` : ""}
                  </span>
                  {sf.lockedName && (
                    <span style={{ padding: "3px 8px", borderRadius: 8, background: "rgba(161,98,7,0.75)", border: "1px solid #facc15", color: "#fef08a", fontSize: 11.5, fontWeight: 800 }}>
                      🎯 锁定：{sf.lockedName}
                    </span>
                  )}
                  {sf.nearGatherPrompt && (
                    <span style={{ padding: "3px 8px", borderRadius: 8, background: "rgba(190,24,93,0.78)", border: "1px solid #f9a8d4", color: "#fce7f3", fontSize: 11.5, fontWeight: 800 }}>
                      {sf.nearGatherPrompt}
                    </span>
                  )}
                </>
              );
            })()}
            {avSnap.mode === "scuba_diving" && (
              <button type="button" onClick={() => gameRef.current?.aviationAndSports?.requestScubaLanding()}
                style={{ padding: "4px 9px", borderRadius: 8, border: "1px solid #64748b", background: "#172436", color: "#fff", fontSize: 11.5 }}>
                沉底站立
              </button>
            )}
            {avSnap.mode === "scuba_diving" && (
              <button type="button" onClick={() => { scubaFrontCamera.current = !scubaFrontCamera.current; }}
                style={{ padding: "4px 9px", borderRadius: 8, border: "1px solid #64748b", background: "#172436", color: "#fff", fontSize: 11.5 }}>
                镜头 V
              </button>
            )}
            {avSnap.mode === "scuba_diving" && ([
              ["yawLeft", "左转 Q"], ["yawRight", "右转 E"], ["ascend", "上浮 R"], ["descend", "下潜 C"],
            ] as const).map(([control, label]) => (
              <button key={control} type="button"
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture(event.pointerId);
                  avKeysRef.current.add(control);
                }}
                onLostPointerCapture={() => avKeysRef.current.delete(control)}
                style={{ touchAction: "none", padding: "4px 8px", borderRadius: 8, border: "1px solid #64748b", background: "#172436", color: "#fff", fontSize: 11.5 }}>
                {label}
              </button>
            ))}
            {avSnap.mode === "beach_concert" && (() => {
              const cc = avSnap.concert;
              const activeId = cc?.currentSongId ?? CONCERT_SONG_LIST[0]?.id ?? "";
              const activeSong = CONCERT_SONG_LIST.find((s) => s.id === activeId) ?? CONCERT_SONG_LIST[0];
              const fmtTime = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
              return (
                <>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      const res = cc?.playing
                        ? gameRef.current?.aviationAndSports?.toggleConcertSong?.()
                        : gameRef.current?.aviationAndSports?.playConcertSong?.(activeId);
                      if (res?.toast) setHud((h) => ({ ...h, toast: res.toast }));
                      const snap = gameRef.current?.aviationAndSports?.snapshot();
                      if (snap) setAvSnap(snap);
                    }}
                    style={{
                      padding: "4px 10px", borderRadius: 8, cursor: "pointer", fontWeight: 800, fontSize: 12,
                      border: "1px solid #f472b6", background: cc?.playing ? "#be185d" : "#831843", color: "#fff",
                    }}
                  >
                    {cc?.playing ? "⏸️ 暂停" : "▶️ 演奏整首"}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      const res = gameRef.current?.aviationAndSports?.nextConcertSong?.();
                      if (res?.toast) setHud((h) => ({ ...h, toast: res.toast }));
                      const snap = gameRef.current?.aviationAndSports?.snapshot();
                      if (snap) setAvSnap(snap);
                    }}
                    style={{
                      padding: "4px 8px", borderRadius: 8, cursor: "pointer", fontWeight: 700, fontSize: 11.5,
                      border: "1px solid #64748b", background: "#1e293b", color: "#e2e8f0",
                    }}
                  >
                    ⏭️ 下一首
                  </button>
                  <div style={{ position: "relative" }}>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        setConcertMenuOpen((v) => !v);
                      }}
                      style={{
                        padding: "4px 10px", borderRadius: 8, cursor: "pointer", fontWeight: 700, fontSize: 12,
                        border: concertMenuOpen ? "1px solid #facc15" : "1px solid #64748b",
                        background: concertMenuOpen ? "#701a75" : "#172436", color: "#fbcfe8",
                      }}
                    >
                      🎵 歌单 / 乐队选位 {concertMenuOpen ? "▴" : "▾"}
                    </button>
                    {concertMenuOpen && (
                      <div
                        style={{
                          position: "absolute", top: "calc(100% + 6px)", right: 0, zIndex: 65,
                          width: "min(460px, 92vw)", boxSizing: "border-box", padding: 10, borderRadius: 12,
                          background: "rgba(15,23,42,0.96)", border: "1px solid rgba(244,114,182,0.5)",
                          boxShadow: "0 12px 32px rgba(0,0,0,0.55)",
                          display: "flex", flexDirection: "column", gap: 8,
                        }}
                      >
                        {activeSong && (
                          <div style={{ fontSize: 11.5, color: "#fbcfe8", fontWeight: 700 }}>
                            🎵 {activeSong.title} · {fmtTime(cc?.elapsedSec ?? 0)} / {fmtTime(cc?.durationSec ?? activeSong.durationSec)}
                          </div>
                        )}
                        <div role="group" aria-label="选择担任角色" style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center" }}>
                          <span style={{ fontSize: 11, color: "#f9a8d4", fontWeight: 700 }}>我担任：</span>
                          {([
                            ["vocal_guitar", "🎤 主唱吉他"],
                            ["drums", "🥁 架子鼓"],
                            ["bass", "🎸 电贝斯"],
                            ["keys", "🎹 键盘"],
                          ] as const).map(([role, label]) => {
                            const active = (cc?.playerRole ?? "vocal_guitar") === role;
                            return (
                              <button
                                type="button"
                                key={role}
                                onClick={(e) => {
                                  e.currentTarget.blur();
                                  const res = gameRef.current?.aviationAndSports?.setConcertBandRole?.(role);
                                  if (res?.toast) setHud((h) => ({ ...h, toast: res.toast }));
                                  const snap = gameRef.current?.aviationAndSports?.snapshot();
                                  if (snap) setAvSnap(snap);
                                }}
                                style={{
                                  padding: "3px 7px", borderRadius: 6, cursor: "pointer", fontSize: 11, fontWeight: active ? 800 : 600,
                                  border: active ? "1px solid #f472b6" : "1px solid rgba(148,163,184,0.35)",
                                  background: active ? "rgba(236,72,153,0.45)" : "rgba(30,41,59,0.75)",
                                  color: active ? "#fff" : "#cbd5e1",
                                }}
                              >
                                {label}{active ? "(你)" : "·NPC"}
                              </button>
                            );
                          })}
                        </div>
                        <div role="group" aria-label="乐队配置" style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center" }}>
                          <span style={{ fontSize: 11, color: "#94a3b8", fontWeight: 700 }}>音轨：</span>
                          {([
                            ["drums", "🥁 鼓"],
                            ["bass", "🎸 贝斯"],
                            ["keys", "🎹 键盘"],
                            ["lead", "🎤 旋律"],
                          ] as const).map(([part, label]) => {
                            const on = cc?.bandMix?.[part] ?? true;
                            return (
                              <button
                                type="button"
                                key={part}
                                onClick={(e) => {
                                  e.currentTarget.blur();
                                  const res = gameRef.current?.aviationAndSports?.toggleConcertBandPart?.(part);
                                  if (res?.toast) setHud((h) => ({ ...h, toast: res.toast }));
                                  const snap = gameRef.current?.aviationAndSports?.snapshot();
                                  if (snap) setAvSnap(snap);
                                }}
                                style={{
                                  padding: "3px 7px", borderRadius: 6, cursor: "pointer", fontSize: 11, fontWeight: on ? 800 : 600,
                                  border: on ? "1px solid #34d399" : "1px solid rgba(148,163,184,0.35)",
                                  background: on ? "rgba(16,185,129,0.28)" : "rgba(30,41,59,0.7)",
                                  color: on ? "#a7f3d0" : "#94a3b8",
                                }}
                              >
                                {label} {on ? "开" : "关"}
                              </button>
                            );
                          })}
                        </div>
                        <div role="group" aria-label="篝火歌单" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 5 }}>
                          {[...(cc?.customSongs ?? []), ...CONCERT_SONG_LIST].map((song) => {
                            const selected = song.id === activeId;
                            return (
                              <button
                                type="button"
                                key={song.id}
                                title={`${song.tag} ${song.title}`}
                                onClick={(e) => {
                                  e.currentTarget.blur();
                                  const res = gameRef.current?.aviationAndSports?.playConcertSong?.(song.id);
                                  if (res?.toast) setHud((h) => ({ ...h, toast: res.toast }));
                                  const snap = gameRef.current?.aviationAndSports?.snapshot();
                                  if (snap) setAvSnap(snap);
                                  setConcertMenuOpen(false);
                                }}
                                style={{
                                  minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                                  padding: "4px 7px", borderRadius: 6, cursor: "pointer", fontSize: 11, fontWeight: selected ? 800 : 600,
                                  border: selected ? "1px solid #facc15" : "1px solid rgba(148,163,184,0.35)",
                                  background: selected ? "rgba(236,72,153,0.35)" : "rgba(30,41,59,0.75)",
                                  color: selected ? "#fef08a" : "#e2e8f0", textAlign: "left",
                                }}
                              >
                                {song.tag} {song.title}
                              </button>
                            );
                          })}
                        </div>
                        <label
                          style={{
                            display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
                            padding: "5px 8px", borderRadius: 7, cursor: "pointer", fontSize: 11.5, fontWeight: 700,
                            border: "1px dashed rgba(250,204,21,0.6)", background: "rgba(113,63,18,0.35)", color: "#fef08a",
                          }}
                        >
                          📂 导入本地真歌播放（MP3 / WAV / M4A）
                          <input
                            type="file"
                            accept="audio/*"
                            style={{ display: "none" }}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              const url = URL.createObjectURL(file);
                              const res = gameRef.current?.aviationAndSports?.addConcertCustomSong?.(file.name, url);
                              if (res?.toast) setHud((h) => ({ ...h, toast: res.toast }));
                              const snap = gameRef.current?.aviationAndSports?.snapshot();
                              if (snap) setAvSnap(snap);
                              setConcertMenuOpen(false);
                              e.target.value = "";
                            }}
                          />
                        </label>
                        <div style={{ display: "flex", gap: 4, alignItems: "center", justifyContent: "space-between" }}>
                          <span style={{ fontSize: 11, color: "#94a3b8", fontWeight: 700 }}>舞台选址：</span>
                          <div style={{ display: "flex", gap: 4 }}>
                            {([
                              ["land", "🏖️ 沙滩陆地（默认）"],
                              ["sea", "🌊 海上浮台"],
                            ] as const).map(([loc, label]) => (
                              <button
                                type="button"
                                key={loc}
                                onClick={async (e) => {
                                  e.currentTarget.blur();
                                  const game = gameRef.current;
                                  if (!game?.aviationAndSports) return;
                                  const pos = game.playerActor?.group.position ?? { x: 0, z: 0 };
                                  const base = getScenicSpotEnu("sz_xiaomeisha_beach") ?? { x: pos.x, z: pos.z };
                                  const targetSite = await game.findOutdoorVenue?.(loc === "sea" ? "scuba_diving" : "camping", base);
                                  if (!targetSite) {
                                    setHud((h) => ({ ...h, toast: loc === "sea" ? "附近未找到合适海面浮台位置" : "附近未找到合适沙滩陆地位置" }));
                                    return;
                                  }
                                  const res = game.aviationAndSports.start("beach_concert", targetSite);
                                  game.teleportTo?.(res.spawnX, res.spawnZ);
                                  game.scene?.setYaw(0, true);
                                  setAvSnap(game.aviationAndSports.snapshot());
                                  setConcertMenuOpen(false);
                                  setHud((h) => ({ ...h, toast: loc === "sea" ? "🌊 已切换至海上浮台音乐节舞台！" : "🏖️ 已切换至小梅沙沙滩陆地舞台！" }));
                                }}
                                style={{
                                  padding: "3px 7px", borderRadius: 6, cursor: "pointer", fontSize: 11, fontWeight: 700,
                                  border: "1px solid rgba(56,189,248,0.45)", background: "rgba(15,23,42,0.8)", color: "#bae6fd",
                                }}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div role="group" aria-label="乐器音符" style={{ display: "flex", gap: 3, flexWrap: "wrap" }}>
                          {(cc?.playerRole === "drums"
                            ? ["底鼓", "军鼓", "闭镲", "开镲", "高通", "低通", "吊镲", "叮镲"]
                            : GUITAR_NOTES
                          ).map((note, index) => (
                            <button type="button" key={note} onClick={() => gameRef.current?.aviationAndSports?.playGuitarNote(index)}
                              aria-label={`弹奏 ${note}`} style={{ padding: "2px 6px", borderRadius: 5, border: "1px solid #475569", background: "#172436", color: "#cbd5e1", fontSize: 10.5 }}>
                              {index + 1} {note}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </>
              );
            })()}
            {avSnap.mode === "hunting" && avSnap.hunting && (() => {
              const ht = avSnap.hunting;
              return (
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <span style={{ padding: "3px 8px", borderRadius: 8, background: "rgba(120,53,15,0.65)", border: "1px solid rgba(251,191,36,0.45)", color: "#fef3c7", fontSize: 11.5, fontWeight: 800 }}>
                    🐺 野狼 {ht.boarsHit} · 🦊 赤狐 {ht.snakesHit} · 🎯 草靶 {ht.targetsHit}
                  </span>
                  <span style={{ padding: "3px 8px", borderRadius: 8, background: "rgba(30,41,59,0.75)", color: "#e2e8f0", fontSize: 11, fontWeight: 700 }}>
                    仰角 {ht.aimPitchDeg >= 0 ? `+${ht.aimPitchDeg}°` : `${ht.aimPitchDeg}°`}（R/C 调仰角）
                  </span>
                  {ht.lockedName && (
                    <span style={{ padding: "3px 8px", borderRadius: 8, background: "rgba(220,38,38,0.85)", color: "#fff", fontSize: 11.5, fontWeight: 800 }}>
                      🎯 已锁定：{ht.lockedName}
                    </span>
                  )}
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      avKeysRef.current.add("huntHold");
                    }}
                    onPointerUp={() => avKeysRef.current.delete("huntHold")}
                    onPointerCancel={() => avKeysRef.current.delete("huntHold")}
                    onLostPointerCapture={() => avKeysRef.current.delete("huntHold")}
                    style={{
                      touchAction: "none",
                      padding: "4px 11px",
                      borderRadius: 8,
                      border: ht.charging ? "1px solid #facc15" : "1px solid #f97316",
                      background: ht.charging ? "#b45309" : "#9a3412",
                      color: "#fff",
                      fontWeight: 800,
                      fontSize: 12,
                      cursor: "pointer",
                    }}
                  >
                    {ht.charging ? `🏹 蓄力 ${ht.chargePct}%（松手放箭）` : "🏹 按住蓄力射箭 [空格]"}
                  </button>
                </div>
              );
            })()}
            {avSnap.mode === "wild_fishing" && avSnap.wildFishing && (() => {
              const wf = avSnap.wildFishing;
              const phaseBtnLabel =
                wf.phase === "ready" ? (wf.hasBait ? "🎣 按住蓄力抛竿 [空格]" : "🪱 挂饵并抛竿 [空格]")
                : wf.phase === "baiting" ? "🪱 正在挂鲜活虾饵..."
                : wf.phase === "charging" ? `⚡ 蓄力 ${wf.castPower}%（松手抛竿）`
                : wf.phase === "casting" ? "🌊 抛竿入水中..."
                : wf.phase === "waiting" ? "🔄 收线重抛 [空格]"
                : wf.phase === "nibble" ? "👀 轻点漂！准备刺鱼"
                : wf.phase === "bite" ? "⚡ 黑漂了！快刺鱼 [空格]"
                : wf.phase === "fighting" ? (wf.fishSurging ? "🔥 大鱼发力！松手卸力" : "🎣 按住收线遛鱼 [空格]")
                : wf.phase === "netting" ? "🥅 抄网抄鱼上岸..."
                : "🧺 取鱼放入鱼护...";
              return (
                <>
                  <span style={{ padding: "3px 8px", borderRadius: 8, background: "rgba(15,118,110,0.45)", border: "1px solid rgba(45,212,191,0.45)", color: "#ccfbf1", fontSize: 11.5, fontWeight: 800 }}>
                    🧺 鱼护 {wf.keepnetCount} 尾
                  </span>
                  {(wf.phase === "ready" || wf.phase === "charging") && (
                    <>
                      {wf.phase === "ready" && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.currentTarget.blur();
                            gameRef.current?.aviationAndSports?.setWildFishingControl?.({ triggerBait: true });
                            const snap = gameRef.current?.aviationAndSports?.snapshot();
                            if (snap) setAvSnap(snap);
                          }}
                          style={{
                            padding: "4px 9px", borderRadius: 8, cursor: "pointer",
                            border: wf.hasBait ? "1px solid #fb7185" : "1px solid #64748b",
                            background: wf.hasBait ? "#881337" : "#172436", color: "#fff", fontSize: 11.5, fontWeight: 700,
                          }}
                        >
                          🪱 {wf.hasBait ? "已挂虾饵" : "挂鱼饵 B"}
                        </button>
                      )}
                      <span style={{ padding: "3px 8px", borderRadius: 8, background: "rgba(30,41,59,0.75)", color: "#bae6fd", fontSize: 11, fontWeight: 700 }}>
                        A/D 瞄准 {wf.aimAngleDeg > 0 ? `右${wf.aimAngleDeg}°` : wf.aimAngleDeg < 0 ? `左${-wf.aimAngleDeg}°` : "正前"} · 力度 {wf.castPower}%
                      </span>
                    </>
                  )}
                  {wf.phase === "fighting" && (
                    <span style={{
                      padding: "3px 8px", borderRadius: 8, fontSize: 11, fontWeight: 800,
                      background: wf.lineTension >= 75 || wf.fishSurging ? "rgba(153,27,27,0.85)" : "rgba(14,116,144,0.65)",
                      color: "#fff", border: "1px solid rgba(255,255,255,0.28)",
                    }}>
                      🐟 {wf.speciesName} · 进度 {wf.fightProgress}% · 张力 {wf.lineTension}%
                    </span>
                  )}
                  {(wf.phase === "waiting" || wf.phase === "nibble") && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        gameRef.current?.aviationAndSports?.setWildFishingControl?.({ toggleRodStand: true });
                        const snap = gameRef.current?.aviationAndSports?.snapshot();
                        if (snap) setAvSnap(snap);
                      }}
                      style={{
                        padding: "4px 9px", borderRadius: 8, cursor: "pointer",
                        border: wf.rodOnStand ? "1px solid #38bdf8" : "1px solid #64748b",
                        background: wf.rodOnStand ? "#0c4a6e" : "#172436", color: "#fff", fontSize: 11.5, fontWeight: 700,
                      }}
                    >
                      🪜 {wf.rodOnStand ? "已架支架 E" : "架上支架 E"}
                    </button>
                  )}
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      avKeysRef.current.add("fishHold");
                      if (wf.phase === "nibble" || wf.phase === "bite" || wf.phase === "waiting") {
                        const game = gameRef.current;
                        const res = game?.aviationAndSports?.triggerAction();
                        if (res && game) {
                          if (res.rewardYuan) game.ledger.credit(res.rewardYuan);
                          if (res.rewardMood) game.needs.enjoy(0, res.rewardMood);
                          setAvSnap(game.aviationAndSports.snapshot());
                          if (res.toast) setHud((h) => ({ ...h, money: game.ledger.money, mood: game.needs.mood, toast: res.toast }));
                        }
                      }
                    }}
                    onPointerUp={() => avKeysRef.current.delete("fishHold")}
                    onLostPointerCapture={() => avKeysRef.current.delete("fishHold")}
                    style={{
                      touchAction: "none", padding: "4px 11px", borderRadius: 999, cursor: "pointer",
                      border: wf.phase === "bite" ? "1px solid #fde047" : "1px solid rgba(56,189,248,0.55)",
                      background: wf.phase === "bite" ? "#ca8a04" : wf.phase === "fighting" && wf.fishSurging ? "#b91c1c" : "#0284c7",
                      color: "#fff", fontWeight: 800, fontSize: 12,
                    }}
                  >
                    {phaseBtnLabel}
                  </button>
                </>
              );
            })()}
            {(!isFlight || avSnap.mode === "drone") && avSnap.mode !== "wild_fishing" && (
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                const game = gameRef.current;
                if (!game?.aviationAndSports) return;
                const res = game.aviationAndSports.triggerAction();
                if (res.rewardYuan) game.ledger.credit(res.rewardYuan);
                if (res.rewardMood) game.needs.enjoy(0, res.rewardMood);
                if (res.restoreEnergy) game.needs.rest();
                setAvSnap(game.aviationAndSports.snapshot());
                if (res.toast) setHud((h) => ({ ...h, money: game.ledger.money, mood: game.needs.mood, energy: game.needs.energy, toast: res.toast }));
              }}
              style={{
                padding: "4px 11px",
                borderRadius: 999,
                border: "none",
                background: meta?.accent ?? "#0284c7",
                color: "#fff",
                fontWeight: 900,
                cursor: "pointer",
              }}
            >
              {meta?.actionLabel ?? "执行动作 [空格]"}
            </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                const game = gameRef.current;
                if (!game?.aviationAndSports) return;
                const res = game.aviationAndSports.triggerSecondaryAction();
                if (res.rewardYuan) game.ledger.credit(res.rewardYuan);
                if (res.rewardMood) game.needs.enjoy(0, res.rewardMood);
                if (res.restoreEnergy) game.needs.rest();
                setAvSnap(game.aviationAndSports.snapshot());
                if (res.toast) setHud((h) => ({ ...h, money: game.ledger.money, mood: game.needs.mood, energy: game.needs.energy, toast: res.toast }));
              }}
              style={{
                padding: "4px 11px",
                borderRadius: 999,
                border: "1px solid rgba(250,204,21,0.65)",
                background: "rgba(234,88,12,0.85)",
                color: "#fff",
                fontWeight: 900,
                cursor: "pointer",
              }}
            >
              {avSnap.mode === "drone" ? "短时加速" : meta?.secondaryActionLabel ?? "✨ 特技 [F]"}
            </button>
            {isFlight && (
              <button
                type="button"
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture(event.pointerId);
                  avKeysRef.current.add("descend");
                }}
                onLostPointerCapture={() => avKeysRef.current.delete("descend")}
                style={{
                  padding: "4px 10px",
                  borderRadius: 999,
                  border: "1px solid rgba(255,255,255,0.25)",
                  background: "rgba(30,41,59,0.85)",
                  color: "#e2e8f0",
                  fontWeight: 800,
                  cursor: "pointer",
                }}
              >
                ↓ 下降 · C
              </button>
            )}
            {avSnap.mode === "helicopter" && avSnap.helicopterRoofBelowM !== undefined && !avSnap.helicopterLanded && (
              <span style={{ padding: "3px 8px", borderRadius: 8, background: "rgba(14,116,144,0.65)", border: "1px solid rgba(56,189,248,0.5)", color: "#e0f2fe", fontSize: 11.5, fontWeight: 800 }}>
                🏢 楼顶距底 {avSnap.helicopterRoofBelowM}m（按 C 缓降）
              </span>
            )}
            {avSnap.mode === "helicopter" && avSnap.helicopterLanded && (
              <button
                type="button"
                onClick={() => {
                  const game = gameRef.current;
                  if (!game?.aviationAndSports) return;
                  const res = game.aviationAndSports.disembarkHelicopter?.();
                  if (res) {
                    setAvSnap(game.aviationAndSports.snapshot());
                    game.teleportTo?.(res.returnX, res.returnZ, res.returnFloorY);
                    setHud((h) => ({ ...h, toast: res.toast }));
                  }
                }}
                style={{
                  padding: "4px 11px",
                  borderRadius: 999,
                  border: "1px solid #4ade80",
                  background: "rgba(22,163,74,0.88)",
                  color: "#fff",
                  fontWeight: 900,
                  cursor: "pointer",
                }}
              >
                🚪 停机下机 [G]
              </button>
            )}
            {avSnap.mode === "airplane" && (
              <button
                type="button"
                onClick={() => {
                  const game = gameRef.current;
                  const res = game?.aviationAndSports?.cycleAirlinerModel?.();
                  if (res && game?.aviationAndSports) {
                    setAvSnap(game.aviationAndSports.snapshot());
                    setHud((h) => ({ ...h, toast: res.toast }));
                  }
                }}
                style={{
                  padding: "4px 10px",
                  borderRadius: 999,
                  border: "1px solid rgba(255,255,255,0.28)",
                  background: "rgba(30,41,59,0.85)",
                  color: "#e0f2fe",
                  fontWeight: 800,
                  cursor: "pointer",
                }}
              >
                ✈️ {avSnap.airlinerModel === "a350" ? "空客 A350" : avSnap.airlinerModel === "a380" ? "空客 A380" : "波音 787"} ▾
              </button>
            )}
            {avSnap.mode === "drone" && (
              <button
                type="button"
                onClick={() => {
                  const game = gameRef.current;
                  if (!game?.aviationAndSports) return;
                  const res = game.aviationAndSports.toggleDroneCamera();
                  setAvSnap(game.aviationAndSports.snapshot());
                  setHud((h) => ({ ...h, toast: res.toast }));
                }}
                style={{
                  padding: "4px 10px",
                  borderRadius: 999,
                  border: "1px solid rgba(255,255,255,0.28)",
                  background: "rgba(30,41,59,0.85)",
                  color: "#e0f2fe",
                  fontWeight: 800,
                  cursor: "pointer",
                }}
              >
                {avSnap.droneCameraActive ? "👁️ 人物视角" : "📷 云台视角"}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const game = gameRef.current;
                if (!game?.aviationAndSports) return;
                const res = game.aviationAndSports.stop();
                setAvSnap(game.aviationAndSports.snapshot());
                if (res) {
                  if (res.returnFloorY !== undefined) {
                    game.teleportTo?.(res.returnX, res.returnZ, res.returnFloorY);
                  } else if (res.landedAtFlightPos && travelRef.current) {
                    travelRef.current(res.returnX, res.returnZ);
                  } else {
                    game.teleportTo?.(res.returnX, res.returnZ);
                  }
                  setHud((h) => ({ ...h, toast: res.toast }));
                }
              }}
              style={{
                padding: "4px 10px",
                borderRadius: 999,
                border: "none",
                background: "#ef4444",
                color: "#fff",
                fontWeight: 800,
                cursor: "pointer",
              }}
            >
              🚪 结束
            </button>
          </div>
        );
      })()}
      {avSnap.mode === "none" && avSnap.parkedHelicopter && (() => {
        const p = gameRef.current?.playerActor?.group.position;
        const near = p ? gameRef.current?.aviationAndSports?.isNearParkedHelicopter?.(p.x, p.y, p.z, 6.5) : false;
        if (!near) return null;
        return (
          <button
            type="button"
            onClick={() => {
              const game = gameRef.current;
              const res = game?.aviationAndSports?.boardParkedHelicopter?.();
              if (res && game?.aviationAndSports) {
                setAvSnap(game.aviationAndSports.snapshot());
                setHud((h) => ({ ...h, toast: res.toast }));
              }
            }}
            style={{
              position: "fixed",
              left: "50%",
              bottom: 92,
              transform: "translateX(-50%)",
              zIndex: 55,
              padding: "9px 20px",
              borderRadius: 999,
              border: "1.5px solid #facc15",
              background: "rgba(15, 23, 42, 0.90)",
              color: "#fef08a",
              fontSize: 13.5,
              fontWeight: 900,
              cursor: "pointer",
              boxShadow: "0 8px 24px rgba(0,0,0,0.48)",
            }}
          >
            🚁 按 E 登上停泊直升机起飞
          </button>
        );
      })()}
      {avSnap.mode === "hunting" && avSnap.hunting && (() => {
        const ht = avSnap.hunting;
        const locked = Boolean(ht.lockedName);
        const gap = Math.round(14 - (ht.chargePct / 100) * 8);
        const color = locked ? "#ef4444" : ht.charging ? "#facc15" : "rgba(255,255,255,0.92)";
        return (
          <div
            aria-label="弓箭十字准星"
            style={{
              position: "fixed",
              left: "50%",
              top: "48%",
              transform: "translate(-50%, -50%)",
              pointerEvents: "none",
              zIndex: 52,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
            }}
          >
            <div style={{ position: "relative", width: 52, height: 52 }}>
              {/* Top / Bottom / Left / Right crosshair ticks (tighten smoothly while charging!) */}
              <div style={{ position: "absolute", left: "50%", top: 26 - gap - 10, width: 2, height: 10, transform: "translateX(-50%)", background: color, boxShadow: "0 0 4px rgba(0,0,0,0.85)" }} />
              <div style={{ position: "absolute", left: "50%", top: 26 + gap, width: 2, height: 10, transform: "translateX(-50%)", background: color, boxShadow: "0 0 4px rgba(0,0,0,0.85)" }} />
              <div style={{ position: "absolute", top: "50%", left: 26 - gap - 10, height: 2, width: 10, transform: "translateY(-50%)", background: color, boxShadow: "0 0 4px rgba(0,0,0,0.85)" }} />
              <div style={{ position: "absolute", top: "50%", left: 26 + gap, height: 2, width: 10, transform: "translateY(-50%)", background: color, boxShadow: "0 0 4px rgba(0,0,0,0.85)" }} />
              {/* Center precision dot */}
              <div style={{ position: "absolute", left: "50%", top: "50%", width: 4, height: 4, borderRadius: 99, transform: "translate(-50%, -50%)", background: color, boxShadow: "0 0 5px rgba(0,0,0,0.9)" }} />
            </div>
            {(ht.charging || locked) && (
              <div style={{ marginTop: 2, padding: "2px 8px", borderRadius: 999, background: "rgba(15,23,42,0.78)", border: `1px solid ${color}`, color: "#fff", fontSize: 11, fontWeight: 800 }}>
                {locked ? `🎯 ${ht.lockedName}` : `⚡ 蓄力 ${ht.chargePct}%`}
              </div>
            )}
          </div>
        );
      })()}
      {avSnap.mode === "scuba_diving" && avSnap.spearfishing && (() => {
        const sf = avSnap.spearfishing;
        const locked = Boolean(sf.lockedName);
        const gap = locked ? 7 : 12;
        const color = locked ? "#facc15" : "rgba(125,211,252,0.92)";
        return (
          <div
            aria-label="海底鱼枪十字准星"
            style={{
              position: "fixed",
              left: "50%",
              top: "48%",
              transform: "translate(-50%, -50%)",
              pointerEvents: "none",
              zIndex: 52,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
            }}
          >
            <div style={{ position: "relative", width: 52, height: 52 }}>
              <div style={{ position: "absolute", left: "50%", top: 26 - gap - 9, width: 2, height: 9, transform: "translateX(-50%)", background: color, boxShadow: "0 0 4px rgba(0,0,0,0.85)" }} />
              <div style={{ position: "absolute", left: "50%", top: 26 + gap, width: 2, height: 9, transform: "translateX(-50%)", background: color, boxShadow: "0 0 4px rgba(0,0,0,0.85)" }} />
              <div style={{ position: "absolute", top: "50%", left: 26 - gap - 9, height: 2, width: 9, transform: "translateY(-50%)", background: color, boxShadow: "0 0 4px rgba(0,0,0,0.85)" }} />
              <div style={{ position: "absolute", top: "50%", left: 26 + gap, height: 2, width: 9, transform: "translateY(-50%)", background: color, boxShadow: "0 0 4px rgba(0,0,0,0.85)" }} />
              <div style={{ position: "absolute", left: "50%", top: "50%", width: 4, height: 4, borderRadius: 99, transform: "translate(-50%, -50%)", background: color, boxShadow: "0 0 5px rgba(0,0,0,0.9)" }} />
            </div>
            {(locked || sf.nearGatherPrompt) && (
              <div style={{ marginTop: 2, padding: "2px 9px", borderRadius: 999, background: "rgba(8,47,73,0.82)", border: `1px solid ${color}`, color: "#fff", fontSize: 11, fontWeight: 800 }}>
                {sf.nearGatherPrompt || `🎯 ${sf.lockedName}`}
              </div>
            )}
          </div>
        );
      })()}
      {avSnap.mode === "drone" && avSnap.droneTelemetry && (() => {
        const dt = avSnap.droneTelemetry;
        const maxRadarM = 160;
        const clampedX = Math.max(-maxRadarM, Math.min(maxRadarM, dt.relX));
        const clampedZ = Math.max(-maxRadarM, Math.min(maxRadarM, dt.relZ));
        const dotX = 50 + (clampedX / maxRadarM) * 38;
        const dotY = 50 + (clampedZ / maxRadarM) * 38;
        const compassDirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
        const compassLabel = compassDirs[Math.round(dt.headingDeg / 45) % 8] ?? "N";
        const mins = String(Math.floor(dt.flightTimeSec / 60)).padStart(2, "0");
        const secs = String(dt.flightTimeSec % 60).padStart(2, "0");
        const modeColor = dt.flightMode === "RTH" ? "#f59e0b" : dt.flightMode === "S-MODE" ? "#f43f5e" : "#22c55e";
        const battColor = dt.batteryPct <= 20 ? "#ef4444" : dt.batteryPct <= 40 ? "#f59e0b" : "#4ade80";
        const vSign = dt.vSpeedMps > 0.05 ? "+" : "";
        const renderStick = (sx: number, sy: number, label: string) => (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
            <div
              style={{
                position: "relative",
                width: 44,
                height: 44,
                borderRadius: "50%",
                background: "radial-gradient(circle at 50% 45%, #1e293b 0%, #090d16 78%)",
                border: "1.5px solid rgba(148,163,184,0.35)",
                boxShadow: "inset 0 3px 8px rgba(0,0,0,0.8)",
              }}
            >
              <div style={{ position: "absolute", left: "50%", top: 4, bottom: 4, width: 1, background: "rgba(148,163,184,0.16)" }} />
              <div style={{ position: "absolute", top: "50%", left: 4, right: 4, height: 1, background: "rgba(148,163,184,0.16)" }} />
              <div
                style={{
                  position: "absolute",
                  left: `${50 + sx * 30}%`,
                  top: `${50 - sy * 30}%`,
                  width: 18,
                  height: 18,
                  transform: "translate(-50%,-50%)",
                  borderRadius: "50%",
                  background: "radial-gradient(circle at 35% 30%, #94a3b8 0%, #334155 58%, #0f172a 100%)",
                  border: "1.5px solid rgba(226,232,240,0.65)",
                  boxShadow: "0 3px 6px rgba(0,0,0,0.7)",
                  transition: "left 60ms linear, top 60ms linear",
                }}
              />
            </div>
            <span style={{ fontSize: 9, color: "#94a3b8", fontWeight: 700, letterSpacing: 0.3 }}>{label}</span>
          </div>
        );
        return (
          <div
            style={{
              position: "fixed",
              right: 16,
              bottom: 76,
              zIndex: 52,
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "10px 12px 10px 12px",
              borderRadius: 24,
              background: "linear-gradient(165deg, #27303f 0%, #151b26 55%, #0c1018 100%)",
              border: "1.5px solid rgba(148,163,184,0.38)",
              boxShadow: "0 18px 42px rgba(0,0,0,0.65), inset 0 1px 1px rgba(255,255,255,0.16)",
              color: "#e2e8f0",
              userSelect: "none",
            }}
          >
            {renderStick(dt.stickL.x, dt.stickL.y, "油门/升降")}
            {/* Center DJI RC Pro OLED Screen */}
            <div
              style={{
                width: 248,
                padding: "7px 9px",
                borderRadius: 12,
                background: "linear-gradient(180deg, #070d19 0%, #0b1324 100%)",
                border: "1.5px solid rgba(56,189,248,0.45)",
                boxShadow: "inset 0 0 16px rgba(14,165,233,0.12)",
                fontSize: 10.5,
              }}
            >
              {/* Top DJI Fly Status Bar */}
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 4, paddingBottom: 5, borderBottom: "1px solid rgba(148,163,184,0.16)" }}>
                <span style={{ padding: "1px 5px", borderRadius: 4, background: modeColor, color: "#020617", fontWeight: 900, fontSize: 9.5 }}>
                  {dt.flightMode}
                </span>
                <span style={{ color: "#cbd5e1", fontSize: 9.5, fontFamily: "monospace" }}>🛰️{dt.satellites}</span>
                <span style={{ display: "inline-flex", alignItems: "flex-end", gap: 1.5 }} title={`O3+ 图传信号 ${dt.signalDbm} dBm`}>
                  {[1, 2, 3, 4, 5].map((bar) => (
                    <span
                      key={bar}
                      style={{
                        width: 2.5,
                        height: 3 + bar * 1.8,
                        borderRadius: 1,
                        background: bar <= dt.signalBars ? "#38bdf8" : "rgba(148,163,184,0.25)",
                      }}
                    />
                  ))}
                  <span style={{ marginLeft: 3, fontSize: 9, color: "#94a3b8", fontFamily: "monospace" }}>O3+</span>
                </span>
                <span style={{ color: battColor, fontWeight: 800, fontSize: 9.5, fontFamily: "monospace" }}>
                  🔋{dt.batteryPct}%·{dt.remainMin}m
                </span>
              </div>

              {/* Middle Attitude / Radar + Telemetry Matrix */}
              <div style={{ display: "flex", gap: 9, alignItems: "center", marginTop: 7 }}>
                {/* Live Artificial Horizon + Home Radar */}
                <div
                  style={{
                    position: "relative",
                    width: 72,
                    height: 72,
                    borderRadius: "50%",
                    border: "1.5px solid rgba(56,189,248,0.6)",
                    overflow: "hidden",
                    flexShrink: 0,
                    background: "#0b1324",
                  }}
                  title={`姿态 俯仰 ${dt.pitchDeg}° / 横滚 ${dt.rollDeg}° · 返航点(黄) / 无人机(蓝)`}
                >
                  {/* Dynamic sky/earth horizon */}
                  <div
                    style={{
                      position: "absolute",
                      inset: -16,
                      transform: `rotate(${-dt.rollDeg}deg) translateY(${dt.pitchDeg * 0.9}px)`,
                      transition: "transform 80ms linear",
                    }}
                  >
                    <div style={{ height: "50%", background: "rgba(14,165,233,0.26)" }} />
                    <div style={{ height: 1, background: "rgba(56,189,248,0.85)" }} />
                    <div style={{ height: "50%", background: "rgba(15,23,42,0.88)" }} />
                  </div>
                  {/* Radar rings */}
                  <div style={{ position: "absolute", left: "50%", top: "50%", width: 40, height: 40, transform: "translate(-50%,-50%)", borderRadius: "50%", border: "1px dashed rgba(148,163,184,0.28)" }} />
                  {/* Home point H */}
                  <div
                    style={{
                      position: "absolute",
                      left: "50%",
                      top: "50%",
                      width: 11,
                      height: 11,
                      transform: "translate(-50%,-50%)",
                      borderRadius: "50%",
                      background: "#facc15",
                      color: "#0f172a",
                      fontSize: 8,
                      fontWeight: 900,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    H
                  </div>
                  {/* Live Drone heading arrow */}
                  <div
                    style={{
                      position: "absolute",
                      left: `${dotX}%`,
                      top: `${dotY}%`,
                      width: 0,
                      height: 0,
                      borderLeft: "4.5px solid transparent",
                      borderRight: "4.5px solid transparent",
                      borderBottom: "10px solid #38bdf8",
                      transform: `translate(-50%,-50%) rotate(${dt.headingDeg}deg)`,
                      filter: "drop-shadow(0 0 4px #38bdf8)",
                    }}
                  />
                  <div style={{ position: "absolute", top: 2, left: "50%", transform: "translateX(-50%)", fontSize: 8, fontWeight: 800, color: "#94a3b8" }}>N</div>
                </div>

                {/* Live Flight Parameters Grid */}
                <div style={{ flex: 1, display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px 6px", fontFamily: "monospace" }}>
                  <div>
                    <div style={{ fontSize: 8.5, color: "#64748b" }}>高度 H</div>
                    <div style={{ fontSize: 12, fontWeight: 800, color: "#f8fafc" }}>{dt.altM.toFixed(1)}<span style={{ fontSize: 9, color: "#94a3b8" }}>m</span></div>
                  </div>
                  <div>
                    <div style={{ fontSize: 8.5, color: "#64748b" }}>距飞手 D</div>
                    <div style={{ fontSize: 12, fontWeight: 800, color: "#f8fafc" }}>{dt.distM}<span style={{ fontSize: 9, color: "#94a3b8" }}>m</span></div>
                  </div>
                  <div>
                    <div style={{ fontSize: 8.5, color: "#64748b" }}>水平 H.S</div>
                    <div style={{ fontSize: 11.5, fontWeight: 800, color: "#38bdf8" }}>{dt.hSpeedMps.toFixed(1)}<span style={{ fontSize: 8.5, color: "#94a3b8" }}>m/s</span></div>
                  </div>
                  <div>
                    <div style={{ fontSize: 8.5, color: "#64748b" }}>垂直 V.S</div>
                    <div style={{ fontSize: 11.5, fontWeight: 800, color: Math.abs(dt.vSpeedMps) > 0.2 ? "#fbbf24" : "#94a3b8" }}>
                      {vSign}{dt.vSpeedMps.toFixed(1)}<span style={{ fontSize: 8.5 }}>m/s</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Sub-telemetry strip */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 6, paddingTop: 4, borderTop: "1px solid rgba(148,163,184,0.14)", fontSize: 9.5, color: "#94a3b8", fontFamily: "monospace" }}>
                <span>HDG {String(dt.headingDeg).padStart(3, "0")}° {compassLabel}</span>
                <span>云台 {dt.gimbalPitchDeg}°</span>
                <span>{dt.batteryVolts.toFixed(1)}V</span>
                <span style={{ color: "#4ade80" }}>● {mins}:{secs}</span>
              </div>

              {/* Bottom Controller Action Buttons */}
              <div style={{ display: "flex", gap: 5, marginTop: 6 }}>
                <button
                  type="button"
                  onClick={() => {
                    const game = gameRef.current;
                    if (!game?.aviationAndSports) return;
                    const res = game.aviationAndSports.toggleDroneCamera();
                    setAvSnap(game.aviationAndSports.snapshot());
                    setHud((h) => ({ ...h, toast: res.toast }));
                  }}
                  style={{
                    flex: 1,
                    padding: "4px 5px",
                    borderRadius: 7,
                    border: "1px solid rgba(56,189,248,0.45)",
                    background: avSnap.droneCameraActive ? "rgba(14,165,233,0.22)" : "rgba(30,41,59,0.85)",
                    color: "#e0f2fe",
                    fontSize: 10,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {avSnap.droneCameraActive ? "📷 4K图传中" : "👁️ 飞手视角"}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    const game = gameRef.current;
                    if (!game?.aviationAndSports) return;
                    const res = game.aviationAndSports.triggerAction();
                    setAvSnap(game.aviationAndSports.snapshot());
                    if (res.toast) setHud((h) => ({ ...h, toast: res.toast }));
                  }}
                  style={{
                    padding: "4px 8px",
                    borderRadius: 7,
                    border: "1px solid rgba(250,204,21,0.45)",
                    background: "rgba(250,204,21,0.15)",
                    color: "#fef08a",
                    fontSize: 10,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  📸 快门
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const game = gameRef.current;
                    if (!game?.aviationAndSports?.returnDroneHome) return;
                    const res = game.aviationAndSports.returnDroneHome();
                    setAvSnap(game.aviationAndSports.snapshot());
                    if (res.toast) setHud((h) => ({ ...h, toast: res.toast }));
                  }}
                  style={{
                    padding: "4px 8px",
                    borderRadius: 7,
                    border: `1px solid ${dt.flightMode === "RTH" ? "#f59e0b" : "rgba(148,163,184,0.35)"}`,
                    background: dt.flightMode === "RTH" ? "rgba(245,158,11,0.28)" : "rgba(30,41,59,0.85)",
                    color: dt.flightMode === "RTH" ? "#fde68a" : "#cbd5e1",
                    fontSize: 10,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  🏠 返航
                </button>
              </div>
            </div>
            {renderStick(dt.stickR.x, dt.stickR.y, "俯仰/横滚")}
          </div>
        );
      })()}
      {aviationModalOpen && (
        <AviationSportsModal
          activeMode={avSnap.mode}
          onCruise={regionId === "sz" && avSnap.mode === "none" && scenicSnap.rideMode === "none" && !hud.inside ? () => {
            const game = gameRef.current;
            const scenic = game?.scenicAttractions;
            if (!scenic || !game || scenic.snapshot().rideMode !== "none" || passengerActive.current) return;
            if (game.vehicle?.driving) game.vehicle.exit();
            const pier = scenic.getAttractionLocations().pier;
            scenic.startRide("cruise", pier);
            setScenicSnap(scenic.snapshot());
            setAviationModalOpen(false);
            setHud((current) => ({ ...current, toast: "已登上深圳湾游轮。用 WASD 在甲板上走动，或点击「进舱内」。" }));
          } : undefined}
          onStart={async (nextMode) => {
            const request = ++outdoorStartRequest.current;
            const game = gameRef.current;
            if (!game?.aviationAndSports) return false;
            const pos = game.playerActor?.group.position ?? { x: 0, z: 0 };
            // Route outdoor, coastal, mountain & snow activities to their REAL Greater Bay Area outdoor venues!
            const outdoorSpotId =
              nextMode === "surfing" || nextMode === "kayak" || nextMode === "scuba_diving"
                ? "sz_dameisha_swim"
                : nextMode === "beach_concert"
                  ? "sz_xiaomeisha_beach"
                  : nextMode === "camping"
                    ? "sz_yangmeikeng"
                    : nextMode === "wild_fishing" || nextMode === "coastal_cycling"
                      ? "sz_bay_fishing"
                      : nextMode === "wild_hiking" || nextMode === "paraglider"
                        ? "sz_wutong_sunrise"
                        : nextMode === "expedition" || nextMode === "hunting"
                          ? "sz_lianhuashan"
                            : nextMode === "skiing"
                              ? "gz_sunac_snow"
                              : null;
            const outdoorSpotEnu = outdoorSpotId ? getScenicSpotEnu(outdoorSpotId) : null;
            const needsCourtClearance =
              nextMode === "surfing" ||
              nextMode === "kayak" ||
              nextMode === "skiing" ||
              nextMode === "coastal_cycling" ||
              nextMode === "paraglider" ||
              nextMode === "basketball" ||
              nextMode === "football" ||
              nextMode === "pingpong" ||
              nextMode === "badminton" ||
              nextMode === "camping" ||
              nextMode === "wild_fishing" ||
              nextMode === "wild_hiking" ||
              nextMode === "expedition" ||
              nextMode === "hunting" ||
              nextMode === "beach_concert" ||
              nextMode === "scuba_diving";
            const baseOrigin = outdoorSpotEnu ?? { x: pos.x, y: "y" in pos ? pos.y : undefined, z: pos.z };
            const requiresOutdoorSite = nextMode === "camping" || nextMode === "wild_fishing" || nextMode === "scuba_diving" || nextMode === "beach_concert";
            const site = requiresOutdoorSite
              ? await game.findOutdoorVenue?.(nextMode, baseOrigin)
              : null;
            if (request !== outdoorStartRequest.current || game !== gameRef.current) return false;
            if (requiresOutdoorSite && !site) {
              setHud((h) => ({ ...h, toast: "附近暂时找不到合适的活动地点。" }));
              return false;
            }
            const origin = site ?? (needsCourtClearance
              ? game.findClearVenueAnchor?.(baseOrigin.x, baseOrigin.z, 13.5) ?? baseOrigin
              : baseOrigin);
            if (game.vehicle?.driving) game.vehicle.exit();
            const res = game.aviationAndSports.start(nextMode, nextMode === "scuba_diving"
              ? { ...origin, returnPoint: site?.returnPoint ?? pos }
              : origin);
            if (site) {
              game.teleportTo?.(res.spawnX, res.spawnZ, nextMode === "scuba_diving" ? -3 : undefined);
              game.scene?.setYaw(site.yaw, true);
              game.playerActor?.setFacing(site.yaw + Math.PI);
            } else if (needsCourtClearance) {
              const jumpDist = Math.hypot(res.spawnX - pos.x, res.spawnZ - pos.z);
              if (jumpDist > 180 && travelRef.current) {
                travelRef.current(res.spawnX, res.spawnZ);
              } else {
                game.teleportTo?.(res.spawnX, res.spawnZ);
              }
              game.scene?.setYaw(0, true);
              game.playerActor?.setFacing(Math.PI);
            }
            sfx("chime");
            setAvSnap(game.aviationAndSports.snapshot());
            setHud((h) => ({ ...h, toast: res.toast }));
            return true;
          }}
          onStop={() => {
            const game = gameRef.current;
            if (!game?.aviationAndSports) return;
            const res = game.aviationAndSports.stop();
            setAvSnap(game.aviationAndSports.snapshot());
            if (res) {
              if (res.returnFloorY !== undefined) {
                game.teleportTo?.(res.returnX, res.returnZ, res.returnFloorY);
              } else if (res.landedAtFlightPos && travelRef.current) {
                travelRef.current(res.returnX, res.returnZ);
              } else {
                game.teleportTo?.(res.returnX, res.returnZ);
              }
              setHud((h) => ({ ...h, toast: res.toast }));
            }
          }}
          onClose={() => { ++outdoorStartRequest.current; setAviationModalOpen(false); }}
        />
      )}
      {parkFlash && (
        <div style={{ position: "fixed", inset: 0, background: "#fff", opacity: 0.72, pointerEvents: "none", zIndex: 120 }} />
      )}
      {parkAlbumOpen && (
        <div
          style={{
            position: "fixed",
            right: 16,
            bottom: 92,
            zIndex: 96,
            width: "min(440px, calc(100vw - 32px))",
            maxHeight: "min(520px, calc(100vh - 140px))",
            overflow: "auto",
            padding: 14,
            borderRadius: 16,
            background: "rgba(15,23,42,0.94)",
            color: "#f8fafc",
            boxShadow: "0 16px 40px rgba(0,0,0,0.4)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <div>
              <b>世界之窗相册 · {parkPhotos.length} 张 · {parkClips.length} 段</b>
              <div style={{ color: "#cbd5e1", fontSize: 11, fontWeight: 700, userSelect: "text", wordBreak: "break-all" }}>{parkExportDir ?? "正在确认保存位置…"}</div>
            </div>
            <button type="button" onClick={() => setParkAlbumOpen(false)} style={{ border: "none", background: "transparent", color: "#e2e8f0", fontWeight: 800, cursor: "pointer" }}>关闭</button>
          </div>
          <div style={{ display: "flex", gap: 8, margin: "10px 0" }}>
            <button
              type="button"
              disabled={parkPhotos.length + parkClips.length === 0}
              onClick={() => {
                const jobs = [
                  ...parkPhotos.map((photo) => saveParkFile(photo.png, parkPhotoFilename(photo.place, photo.takenAt))),
                  ...parkClips.map((clip, index) => saveParkFile(clip.blob, parkClipFilename(clip.place, clip.takenAt, clip.mime), index === 0)),
                ];
                void Promise.all(jobs).then((paths) => {
                  const folder = paths[0]?.replace(/\/[^/]+$/, "") ?? parkExportDir;
                  setHud((h) => ({ ...h, toast: folder ? `已保存到 ${folder}` : "没有写进下载文件夹" }));
                }).catch(() => {
                  setHud((h) => ({ ...h, toast: "没有写进下载文件夹" }));
                });
              }}
              style={{ padding: "6px 12px", borderRadius: 999, border: "none", background: "#f8fafc", color: "#0f172a", fontWeight: 800, cursor: "pointer" }}
            >
              导出全部
            </button>
            <button
              type="button"
              disabled={parkPhotos.length + parkClips.length === 0}
              onClick={() => {
                setParkPhotos([]);
                setParkClips((list) => {
                  for (const clip of list) releaseParkClip(clip);
                  return [];
                });
              }}
              style={{ padding: "6px 12px", borderRadius: 999, border: "none", background: "#334155", color: "#f8fafc", fontWeight: 800, cursor: "pointer" }}
            >
              清空
            </button>
          </div>
          {parkPhotos.length + parkClips.length === 0 && <div style={{ color: "#94a3b8", fontSize: 13 }}>还没有内容。取景后点快门或录像，再从这里播放和导出。</div>}
          <div style={{ display: "grid", gap: 10 }}>
            {parkPhotos.map((photo) => (
              <article key={photo.id} style={{ background: "#020617", borderRadius: 12, overflow: "hidden" }}>
                <img src={photo.png} alt={photo.place} style={{ width: "100%", display: "block" }} />
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: 8 }}>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 13 }}>{photo.place}</div>
                    <div style={{ color: "#94a3b8", fontSize: 11 }}>{new Date(photo.takenAt).toLocaleString("zh-CN")}</div>
                    {photo.savedPath && <div style={{ color: "#e2e8f0", fontSize: 11, userSelect: "text", wordBreak: "break-all" }}>{photo.savedPath}</div>}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      void saveParkFile(photo.png, parkPhotoFilename(photo.place, photo.takenAt), true).then((path) => {
                        setParkPhotos((list) => list.map((item) => item.id === photo.id ? { ...item, savedPath: path } : item));
                        setHud((h) => ({ ...h, toast: `📸 已保存：${path}` }));
                      }).catch(() => {
                        setHud((h) => ({ ...h, toast: "📸 没有写进下载文件夹" }));
                      });
                    }}
                    style={{ padding: "6px 10px", borderRadius: 999, border: "none", background: "#0f766e", color: "#fff", fontWeight: 800, cursor: "pointer" }}
                  >
                    导出
                  </button>
                </div>
              </article>
            ))}
            {parkClips.map((clip) => (
              <article key={clip.id} style={{ background: "#020617", borderRadius: 12, overflow: "hidden" }}>
                <video
                  src={clip.url}
                  poster={clip.poster || undefined}
                  controls
                  playsInline
                  preload="metadata"
                  style={{ width: "100%", display: "block", background: "#000" }}
                />
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: 8 }}>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 13 }}>🎬 {clip.place}</div>
                    <div style={{ color: "#94a3b8", fontSize: 11 }}>{(clip.durationMs / 1000).toFixed(1)} 秒 · {new Date(clip.takenAt).toLocaleString("zh-CN")}</div>
                    {clip.savedPath && <div style={{ color: "#e2e8f0", fontSize: 11, userSelect: "text", wordBreak: "break-all" }}>{clip.savedPath}</div>}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      void saveParkFile(clip.blob, parkClipFilename(clip.place, clip.takenAt, clip.mime), true).then((path) => {
                        setParkClips((list) => list.map((item) => item.id === clip.id ? { ...item, savedPath: path } : item));
                        setHud((h) => ({ ...h, toast: `🎬 已保存：${path}` }));
                      }).catch(() => {
                        setHud((h) => ({ ...h, toast: "🎬 没有写进下载文件夹" }));
                      });
                    }}
                    style={{ padding: "6px 10px", borderRadius: 999, border: "none", background: "#0f766e", color: "#fff", fontWeight: 800, cursor: "pointer" }}
                  >
                    导出
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}
      {scenicModalOpen && (
        <ScenicPlayModal
          regionId={regionId}
          regionName={GBA_REGION_NAMES[regionId]}
          money={hud.money}
          hasAnnualPass={annualPassOwned}
          completedStamps={scenicStamps}
          snap={scenicSnap}
          initialSpot={scenicInitialSpot}
          onClose={() => { setScenicModalOpen(false); setScenicInitialSpot(null); }}
          onBuyAnnualPass={() => {
            const game = gameRef.current;
            if (!game || annualPassOwned) return;
            if (!game.ledger.debit(ANNUAL_PASS_PRICE)) {
              setHud((h) => ({ ...h, toast: `余额不足 ¥${ANNUAL_PASS_PRICE}，无法办理大湾区 11 城文旅年卡` }));
              return;
            }
            setGbaAnnualPassOwned();
            setAnnualPassOwned(true);
            sfx("chime");
            setHud((h) => ({
              ...h,
              money: game.ledger.money,
              toast: "💳 已办理「大湾区 11 城文旅年卡」！全湾区所有景区免门票 + 享 VIP 免排队通道！",
            }));
          }}
          onEnterAttraction={(spec, useVip, receipt) => {
            const game = gameRef.current;
            if (!game?.scenicAttractions) return;
            const isFree = spec.ticketPrice === 0 || annualPassOwned;
            const totalCost = receipt ? receipt.paidAmount : isFree ? 0 : spec.ticketPrice + (useVip ? spec.vipExtra : 0);
            if (totalCost > 0 && !game.ledger.debit(totalCost)) {
              setHud((h) => ({ ...h, toast: `余额不足 ¥${totalCost}，无法购买「${spec.name}」门票` }));
              return;
            }
            const spotGpsOrigin = getScenicSpotEnu(spec.id) ?? undefined;
            game.scenicPhysicalWorld?.clear();
            if (SCENIC_UNIQUE_EXPERIENCES[spec.id]) {
              const initScenic = { spotId: spec.id, doneSteps: [] };
              activeUniqueScenicRef.current = initScenic;
              setActiveUniqueScenic(initScenic);
              setScenicCheckpoints([]);
            }
            if (spec.cityId && spec.cityId !== "all" && spec.cityId !== regionId) {
              setRegionId(spec.cityId as GbaRegionId);
            }
            const payLabel = receipt?.methodLabel ?? (annualPassOwned ? "大湾区年卡" : "微信支付");
            const payCode = receipt?.verifyCode ?? "8842 9106 3357";

            // For rides with physical 3D Ticket Booth -> Handheld Ticket -> Queue -> Turnstile -> Board flow!
            const ticketedRideMap: Partial<Record<typeof spec.actionKind, import("./render/scenicAttractions").ScenicRideMode>> = {
              ferris: "ferris",
              city_tour_ferris: "ferris",
              coaster: "coaster",
              yacht: "cruise",
              speedboat: "cruise",
              disneyland: "disneyland",
              hiking_sunrise: "hiking",
              hiking_nightview: "hiking",
              cable_car: "cable_car",
              bungee_drop: "bungee",
              fireworks_show: "fireworks",
              world_outdoor: "world_plaza",
              world_theater: "world_theater",
            };
            const ticketedTarget = ticketedRideMap[spec.actionKind];
            if (ticketedTarget) {
              setScenicModalOpen(false);
              setScenicInitialSpot(null);
              const pos = game.playerActor?.group.position ?? { x: 0, z: 0 };
              // Physical realism: mountain climbing requires physically arriving at the mountain foot first
              // (never magically teleport across the city onto a mountain peak from another attraction!)
              if (ticketedTarget === "hiking") {
                const isLianhua = spec.name.includes("莲花山");
                const trailhead = isLianhua ? { x: 11001, z: -166 } : (spotGpsOrigin ?? { x: 26547, z: -2360 });
                const distM = Math.hypot(trailhead.x - pos.x, trailhead.z - pos.z);
                if (distM > 1500) {
                  setWaypoint({ name: `${spec.name}（山脚登山口）`, x: trailhead.x, z: trailhead.z });
                  setGuideMode("drive");
                  setHud((h) => ({
                    ...h,
                    toast: `📍 你当前距「${spec.name}」山脚约 ${(distM / 1000).toFixed(1)} 公里，不能跨城空降登山！已为你开启山脚导航，抵达登山口后即可开爬。`,
                  }));
                  return;
                }
              }
              if (game.vehicle?.driving) game.vehicle.exit();
              const hikeOpts =
                spec.actionKind === "hiking_sunrise" || spec.actionKind === "hiking_nightview"
                  ? { peakName: spec.name, peakElevationM: spec.peakElevationM ?? 943, isNightView: spec.actionKind === "hiking_nightview", targetOrigin: spotGpsOrigin }
                  : spec.actionKind === "cable_car"
                    ? { peakName: spec.name, peakElevationM: spec.peakElevationM ?? 552, isNightView: spec.id === "hk_victoria_peak", targetOrigin: spotGpsOrigin }
                    : spec.actionKind === "bungee_drop"
                      ? { peakName: spec.name, peakElevationM: spec.peakElevationM ?? 233, targetOrigin: spotGpsOrigin }
                      : spec.actionKind === "fireworks_show"
                        ? { peakName: spec.name, peakElevationM: 0, targetOrigin: spotGpsOrigin }
                        : spec.actionKind === "yacht" || spec.actionKind === "speedboat"
                          ? { peakName: spec.name, peakElevationM: 0, targetOrigin: spotGpsOrigin }
                          : undefined;
              const startPos = game.scenicAttractions.startTicketedEntry(
                ticketedTarget,
                { x: pos.x, z: pos.z },
                game.playerActor?.group,
                {
                  attractionName: spec.name,
                  attractionId: spec.id,
                  price: totalCost,
                  methodLabel: payLabel,
                  verifyCode: payCode,
                  useVip: useVip || annualPassOwned,
                },
                hikeOpts,
              );
              game.teleportTo?.(startPos.x, startPos.z);
              if (ticketedTarget === "world_plaza") {
                const exp = SCENIC_UNIQUE_EXPERIENCES[spec.id];
                const locs = game.scenicAttractions.getAttractionLocations();
                if (exp) {
                  game.scenicPhysicalWorld?.activateCheckpoints(
                    spec.id,
                    { x: locs.worldWindow.x, y: startPos.y, z: locs.worldWindow.z },
                    exp.steps,
                    [],
                    false,
                  );
                }
              } else if (ticketedTarget === "cruise") {
                const exp = SCENIC_UNIQUE_EXPERIENCES[spec.id];
                const waterOrigin = spotGpsOrigin ?? { x: startPos.x, z: startPos.z };
                game.scenicPhysicalWorld?.setMarineBuoyCourseActive(true, { x: waterOrigin.x, y: startPos.y, z: waterOrigin.z });
                if (exp) {
                  game.scenicPhysicalWorld?.activateCheckpoints(
                    spec.id,
                    { x: waterOrigin.x, y: startPos.y, z: waterOrigin.z },
                    exp.steps,
                    [],
                    false,
                  );
                }
              }
              sfx("chime");
              setScenicSnap(game.scenicAttractions.snapshot());
              setHud((h) => ({
                ...h,
                money: game.ledger.money,
                toast: game.scenicAttractions?.snapshot().entryPhase === "booth"
                  ? `🎫 【${payLabel}】支付 ¥${totalCost} 成功！已在 3D 售票厅拿到实体门票（核销码 ${payCode}），请沿护栏前往闸机扫码！`
                  : `🎫 【${payLabel}】支付 ¥${totalCost} 成功！已手持「${spec.name}」实体门票（核销码 ${payCode}）核销入场！`,
              }));
              return;
            }

            const launchAttraction = () => {
              if (game.interiors?.inside) game.interiors.exit();
              const pos = game.playerActor?.group.position ?? { x: 0, z: 0 };
              const locs = game.scenicAttractions!.getAttractionLocations();
              const exp = SCENIC_UNIQUE_EXPERIENCES[spec.id];
              const activateScenicVenueAndBeacons = (anchorX: number, anchorZ: number) => {
                const ay = game.groundHeightAt ? game.groundHeightAt(anchorX, anchorZ) : 0;
                if (spec.id === "sz_infinity_pool" || spec.id === "hz_tanyue_howard" || spec.id === "jm_gudou_hotspring") {
                  game.scenicPhysicalWorld?.setSwimmingPoolActive(true, { x: anchorX, y: ay, z: anchorZ });
                } else if (
                  spec.id === "mo_hac_sa" ||
                  spec.id === "sz_dameisha_swim" ||
                  spec.id === "sz_xiaomeisha_beach" ||
                  spec.id === "sz_yangmeikeng" ||
                  spec.id === "hk_repulse_bay" ||
                  spec.id === "hz_xunliao_swim" ||
                  spec.id === "zh_lovers_road"
                ) {
                  game.scenicPhysicalWorld?.setBeachBoardwalkActive(true, { x: anchorX, y: ay, z: anchorZ });
                } else if (spec.id === "sz_bay_glory" || spec.id === "mo_tower" || spec.id === "mo_bungee" || spec.id === "gz_canton_tower" || spec.id === "hk_victoria_peak") {
                  game.scenicPhysicalWorld?.setSkyDeckActive(true, { x: anchorX, y: ay, z: anchorZ });
                } else if (
                  spec.id === "sz_wutong_sunrise" || spec.id === "sz_lianhuashan" || spec.id === "gz_baiyun_mt" ||
                  spec.id === "fs_xiqiao_mt" || spec.id === "dg_yinping_mt" || spec.id === "zs_wugui_mt" ||
                  spec.id === "hz_luofu_mt" || spec.id === "jm_guifeng_mt" || spec.id === "zq_dinghu_mt"
                ) {
                  game.scenicPhysicalWorld?.setMountainSummitActive(true, { x: anchorX, y: ay, z: anchorZ });
                } else if (
                  spec.id === "fs_lingnan" || spec.id === "jm_kaiping" || spec.id === "zs_sunwen" ||
                  spec.id === "hz_westlake" || spec.id === "zq_sevenstar" || spec.id === "dg_songshan_boat" ||
                  spec.id === "gz_pearl_cruise" || spec.id === "zh_lovers_road"
                ) {
                  game.scenicPhysicalWorld?.setHeritagePlazaActive(true, { x: anchorX, y: ay, z: anchorZ });
                }
                if (exp) {
                  game.scenicPhysicalWorld?.activateCheckpoints(
                    spec.id,
                    { x: anchorX, y: ay, z: anchorZ },
                    exp.steps,
                    [],
                    false,
                  );
                }
              };
              sfx("chime");
              if (spec.id === "zh_chimelong") {
                // Flagship Walkable 3D Venue: Zhuhai Chimelong Whale Shark Underwater Acrylic Tunnel!
                if (game.vehicle?.driving) game.vehicle.exit();
                const tunnelCenter = spotGpsOrigin ?? { x: pos.x, z: pos.z };
                const ty = game.groundHeightAt ? game.groundHeightAt(tunnelCenter.x, tunnelCenter.z) : 0;
                game.scenicPhysicalWorld?.setWhaleSharkTunnelActive(true, { x: tunnelCenter.x, y: ty, z: tunnelCenter.z });
                game.teleportTo?.(tunnelCenter.x, tunnelCenter.z + 11.2);
                game.scene?.setYaw(0, true);
                game.playerActor?.setFacing(Math.PI);
                if (exp) {
                  game.scenicPhysicalWorld?.activateCheckpoints(
                    spec.id,
                    { x: tunnelCenter.x, y: ty, z: tunnelCenter.z },
                    exp.steps,
                    [],
                    true,
                  );
                }
                setHud((h) => ({
                  ...h,
                  money: game.ledger.money,
                  toast: "🐋 滴！检票进入珠海长隆【3D 鲸鲨海底亚克力隧道】！WASD 漫步海底隧道，抬头欣赏 9.5 米鲸鲨与魔鬼鱼群，依次走入发光打卡点！",
                }));
              } else if (
                spec.id === "zh_chimelong_penguin" ||
                spec.id === "zh_chimelong_beluga" ||
                spec.id === "zh_chimelong_spaceship" ||
                spec.id === "mo_house_water" ||
                spec.id === "fs_lingnan" ||
                spec.id === "gz_chimelong_safari" ||
                spec.id === "gz_chimelong_circus" ||
                spec.id === "zs_sunwen" ||
                spec.id === "jm_kaiping" ||
                spec.id === "mo_ruins_st_paul" ||
                spec.id === "zh_riyuebei" ||
                spec.id === "sz_dapeng_fortress" ||
                spec.id === "sz_gankeng_town" ||
                spec.id === "gz_shamian_island" ||
                spec.id === "gz_yongqingfang" ||
                spec.id === "hk_avenue_stars" ||
                spec.id === "hk_west_kowloon" ||
                spec.id === "sz_penguin_island" ||
                spec.id === "sz_dji_sky_city" ||
                spec.id === "sz_fairy_lake" ||
                spec.id === "sz_splendid_china" ||
                spec.id === "gz_chen_clan" ||
                spec.id === "gz_sunac_snow" ||
                spec.id === "gz_yuexiu_park" ||
                spec.id === "mo_parisian_tower" ||
                spec.id === "mo_fisherman_wharf" ||
                spec.id === "zh_yuanming_new" ||
                spec.id === "fs_qinghui_garden" ||
                spec.id === "dg_humen_fort" ||
                spec.id === "zs_sun_yatsen_home" ||
                spec.id === "zh_hzmb_bridge" ||
                spec.id === "zs_shenzhong_link" ||
                spec.id === "jm_chikan_town" ||
                spec.id === "zq_song_wall" ||
                spec.id === "zq_ziyungu" ||
                spec.id === "dg_keyuan_garden" ||
                spec.id === "zs_zhanyuan_garden" ||
                spec.id === "sz_baoan_t3_spot"
              ) {
                if (spec.id === "sz_baoan_t3_spot") {
                  game.enterFilmSet?.({
                    id: "pub-baoan-t3",
                    name: "深圳宝安机场 · T3 大飞鱼航站楼",
                    layout: "baoanAirportT3",
                    role: "lobby",
                    w: 30.0,
                    d: 22.0,
                    h: 10.0,
                  });
                  setHud((h) => ({ ...h, money: game.ledger.money, toast: "✈️ 已步入深圳宝安机场 T3 大飞鱼航站楼！按 E 过安检即可直接登机起飞！" }));
                  return;
                }
                // Dedicated Walkable 3D Physical Venues (ZERO generic indoor room fallbacks!)
                if (game.vehicle?.driving) game.vehicle.exit();
                const rawVenueCenter = spotGpsOrigin ?? { x: pos.x, z: pos.z };
                const venueCenter = game.findClearVenueAnchor?.(rawVenueCenter.x, rawVenueCenter.z, 13.5) ?? rawVenueCenter;
                const vy = game.groundHeightAt ? game.groundHeightAt(venueCenter.x, venueCenter.z) : 0;
                if (spec.id === "zh_chimelong_penguin" || spec.id === "gz_sunac_snow") {
                  game.scenicPhysicalWorld?.setPenguinHabitatActive(true, { x: venueCenter.x, y: vy, z: venueCenter.z });
                } else if (
                  spec.id === "sz_penguin_island" ||
                  spec.id === "sz_dji_sky_city" ||
                  spec.id === "mo_parisian_tower" ||
                  spec.id === "zh_hzmb_bridge" ||
                  spec.id === "zs_shenzhong_link"
                ) {
                  game.scenicPhysicalWorld?.setSkyDeckActive(true, { x: venueCenter.x, y: vy, z: venueCenter.z });
                } else if (spec.id === "zh_chimelong_beluga") {
                  game.scenicPhysicalWorld?.setBelugaShowActive(true, { x: venueCenter.x, y: vy, z: venueCenter.z });
                } else if (spec.id === "zh_chimelong_spaceship") {
                  game.scenicPhysicalWorld?.setSpaceshipSubActive(true, { x: venueCenter.x, y: vy, z: venueCenter.z });
                } else if (spec.id === "mo_house_water") {
                  game.scenicPhysicalWorld?.setWaterDanceStageActive(true, { x: venueCenter.x, y: vy, z: venueCenter.z });
                } else if (spec.id === "fs_lingnan") {
                  game.scenicPhysicalWorld?.setLionDanceArenaActive(true, { x: venueCenter.x, y: vy, z: venueCenter.z });
                } else if (spec.id === "gz_chimelong_safari") {
                  game.scenicPhysicalWorld?.setSafariParkActive(true, { x: venueCenter.x, y: vy, z: venueCenter.z });
                } else if (spec.id === "gz_chimelong_circus") {
                  game.scenicPhysicalWorld?.setCircusArenaActive(true, { x: venueCenter.x, y: vy, z: venueCenter.z });
                } else {
                  game.scenicPhysicalWorld?.setHeritagePlazaActive(true, { x: venueCenter.x, y: vy, z: venueCenter.z });
                }
                game.teleportTo?.(venueCenter.x, venueCenter.z + 9.2);
                game.scene?.setYaw(0, true);
                game.playerActor?.setFacing(Math.PI);
                if (exp) {
                  game.scenicPhysicalWorld?.activateCheckpoints(
                    spec.id,
                    { x: venueCenter.x, y: vy, z: venueCenter.z },
                    exp.steps,
                    [],
                    true,
                  );
                }
                const venueToastMap: Record<string, string> = {
                  zh_chimelong_penguin: "🐧 滴！进入珠海长隆【3D 极地企鹅馆冰雪极光池】！WASD 漫步冰池围观摇摆帝企鹅群并打卡光柱！",
                  zh_chimelong_beluga: "🐬 滴！进入珠海长隆【3D 白鲸剧场水中芭蕾池】！观赏双白鲸跃水与发光水泡环并打卡光柱！",
                  zh_chimelong_spaceship: "🚀 滴！登临【珠海长隆飞船乐园 · 3D 深海潜艇舱】！透过全景窗观赏发光荧光水母并打卡光柱！",
                  mo_house_water: "🎭 滴！步入澳门新濠天地【3D 水舞间圆形液压水舞台】！观赏 8 柱高压喷泉与高空飞环并打卡光柱！",
                  fs_lingnan: "🦁 滴！进入佛山祖庙【3D 梅花桩高桩醒狮演武场】！观赏腾跃南狮与战鼓并打卡光柱！",
                  gz_chimelong_safari: "🦒 滴！进入广州长隆【3D 非洲草原长颈鹿栖息区】！漫步草原与长颈鹿互动并打卡光柱！",
                  gz_chimelong_circus: "🎪 滴！步入广州长隆【3D 红金国际大马戏环形主舞台】！观赏烈焰飞环与高空秋千并打卡光柱！",
                  zs_sunwen: "🏮 滴！抵达中山孙文西路【3D 百年骑楼古戏台广场】！漫步红灯笼长廊打卡光柱！",
                  jm_kaiping: "🏰 滴！抵达江门开平自力村【3D 世遗碉楼田园古戏台】！打卡百年碉楼光柱！",
                  mo_ruins_st_paul: "🏛️ 滴！抵达世界遗产【澳门大三巴牌坊光影广场】！漫步大石阶与花灯长廊打卡光柱！",
                };
                setHud((h) => ({ ...h, money: game.ledger.money, toast: venueToastMap[spec.id] ?? `✨ 已抵达「${spec.name}」3D 实景场馆！` }));
              } else if (spec.actionKind === "coaster") {
                if (game.vehicle?.driving) game.vehicle.exit();
                const st = game.scenicAttractions!.startRide("coaster", { x: pos.x, z: pos.z });
                if (st) game.teleportTo?.(st.x, st.z);
                setScenicSnap(game.scenicAttractions!.snapshot());
                setHud((h) => ({ ...h, money: game.ledger.money, toast: `🎢 滴！验票通过！已坐上「${spec.name}」前排准备俯冲！` }));
              } else if (spec.actionKind === "ferris" || spec.actionKind === "city_tour_ferris") {
                if (game.vehicle?.driving) game.vehicle.exit();
                const st = game.scenicAttractions!.startRide("ferris", { x: pos.x, z: pos.z });
                if (st) {
                  game.teleportTo?.(st.x, st.z);
                  activateScenicVenueAndBeacons(st.x, st.z);
                }
                setScenicSnap(game.scenicAttractions!.snapshot());
                setHud((h) => ({ ...h, money: game.ledger.money, toast: `🎡 滴！验票通过！已登临「${spec.name}」高空全景座舱！` }));
              } else if (spec.actionKind === "world_theater" || spec.actionKind === "city_tour_indoor") {
                const indoorLayout =
                  spec.id === "fs_lingnan" ? "dojo" : spec.id === "zs_sunwen" ? "teahouse" : "worldTheater";
                game.enterFilmSet?.({
                  id: `scenic-indoor-${spec.id}`,
                  name: spec.name,
                  layout: indoorLayout,
                  role: "shop",
                  w: 16,
                  d: 13,
                  h: 4.8,
                });
                const roomPos = game.playerActor?.group.position ?? { x: 0, y: 0, z: 0 };
                if (exp) {
                  game.scenicPhysicalWorld?.activateCheckpoints(
                    spec.id,
                    { x: roomPos.x, y: roomPos.y, z: roomPos.z },
                    exp.steps,
                    [],
                    true,
                  );
                }
                setHud((h) => ({ ...h, money: game.ledger.money, toast: `🎭 滴！验票入场「${spec.name}」！请 WASD 步行前往场馆内 3 处发光打卡点！` }));
              } else if (spec.actionKind === "world_outdoor") {
                game.teleportTo?.(locs.worldWindow.x, locs.worldWindow.z + 18);
                if (exp) {
                  const wy = game.groundHeightAt ? game.groundHeightAt(locs.worldWindow.x, locs.worldWindow.z) : 0;
                  game.scenicPhysicalWorld?.activateCheckpoints(
                    spec.id,
                    { x: locs.worldWindow.x, y: wy, z: locs.worldWindow.z },
                    exp.steps,
                    [],
                    false,
                  );
                }
                setHud((h) => ({ ...h, money: game.ledger.money, toast: `🗼 滴！验票入园！请 WASD 依次步行打卡铁塔、金字塔与瀑布光柱！` }));
              } else if (spec.actionKind === "fishing") {
                if (game.vehicle?.driving) game.vehicle.exit();
                const fishOrigin = spotGpsOrigin ?? locs.pier;
                game.teleportTo?.(fishOrigin.x, fishOrigin.z);
                activateScenicVenueAndBeacons(fishOrigin.x, fishOrigin.z);
                game.scenicAttractions!.castFishingLine(fishOrigin, 0);
                setScenicSnap(game.scenicAttractions!.snapshot());
                setHud((h) => ({ ...h, toast: `🎣 已抵达「${spec.name}」水岸抛竿！等浮标剧烈抖动下沉时点「提竿收线」钓起大鱼！` }));
              } else if (spec.actionKind === "swimming") {
                if (game.vehicle?.driving) game.vehicle.exit();
                const clearSwimOrigin = spotGpsOrigin
                  ? (game.findClearVenueAnchor?.(spotGpsOrigin.x, spotGpsOrigin.z, 14) ?? spotGpsOrigin)
                  : undefined;
                const st = game.scenicAttractions!.startRide("swimming", { x: pos.x, z: pos.z }, {
                  peakName: spec.name,
                  peakElevationM: 0,
                  targetOrigin: clearSwimOrigin,
                });
                if (st) {
                  const anchorPt = clearSwimOrigin ?? { x: st.x, z: st.z };
                  activateScenicVenueAndBeacons(anchorPt.x, anchorPt.z);
                  game.teleportTo?.(st.x, st.z);
                }
                setScenicSnap(game.scenicAttractions!.snapshot());
                setHud((h) => ({
                  ...h,
                  toast: spec.id === "sz_infinity_pool"
                    ? `🏊 已跃入「${spec.name}」28°C 蓝光恒温泳道！WASD 自由畅游，或点击上方「☀️ 躺椅晒太阳」上岸小憩！`
                    : `🏖️ 已跃入「${spec.name}」碧蓝海浪！WASD 自由泳/蛙泳/仰泳畅游，或点击上方「☀️ 躺椅晒太阳」享受日光浴！`,
                }));
              } else if (spec.actionKind === "hiking_sunrise" || spec.actionKind === "hiking_nightview") {
                if (game.vehicle?.driving) game.vehicle.exit();
                const isNight = spec.actionKind === "hiking_nightview";
                const st = game.scenicAttractions!.startRide("hiking", { x: pos.x, z: pos.z }, {
                  peakName: spec.name,
                  peakElevationM: spec.peakElevationM ?? 943,
                  isNightView: isNight,
                });
                if (st) {
                  game.teleportTo?.(st.x, st.z);
                  activateScenicVenueAndBeacons(st.x, st.z);
                }
                setScenicSnap(game.scenicAttractions!.snapshot());
                setHud((h) => ({
                  ...h,
                  money: game.ledger.money,
                  toast: isNight
                    ? `🏔️ 已踏上「${spec.name}」登山步道！登顶后自动切换维港璀璨夜景！`
                    : `🏔️ 已踏上「${spec.name}」登山步道！登顶后自动迎接金色日出云海！`,
                }));
              } else if (spec.actionKind === "cable_car") {
                if (game.vehicle?.driving) game.vehicle.exit();
                const isNight = spec.cityId === "hk";
                const st = game.scenicAttractions!.startRide("cable_car", { x: pos.x, z: pos.z }, {
                  peakName: spec.name,
                  peakElevationM: spec.peakElevationM ?? 552,
                  isNightView: isNight,
                });
                if (st) {
                  game.teleportTo?.(st.x, st.z);
                  activateScenicVenueAndBeacons(st.x, st.z);
                }
                setScenicSnap(game.scenicAttractions!.snapshot());
                setHud((h) => ({
                  ...h,
                  money: game.ledger.money,
                  toast: `🚠 滴！缆车套票验票通过！已登临「${spec.name}」缓缓攀升！`,
                }));
              } else if (spec.actionKind === "bungee_drop") {
                if (game.vehicle?.driving) game.vehicle.exit();
                const st = game.scenicAttractions!.startRide("bungee", { x: pos.x, z: pos.z }, {
                  peakName: spec.name,
                  peakElevationM: spec.peakElevationM ?? 233,
                });
                if (st) {
                  game.teleportTo?.(st.x, st.z);
                  activateScenicVenueAndBeacons(st.x, st.z);
                }
                setScenicSnap(game.scenicAttractions!.snapshot());
                setHud((h) => ({
                  ...h,
                  money: game.ledger.money,
                  toast: `🪂 已站上「${spec.name}」高空跳台与玻璃观景广场！3、2、1——纵身一跃！！`,
                }));
              } else if (spec.actionKind === "fireworks_show") {
                if (game.vehicle?.driving) game.vehicle.exit();
                const st = game.scenicAttractions!.startRide("fireworks", { x: pos.x, z: pos.z }, {
                  peakName: spec.name,
                  peakElevationM: 0,
                });
                if (st) {
                  game.teleportTo?.(st.x, st.z);
                  activateScenicVenueAndBeacons(st.x, st.z);
                }
                setScenicSnap(game.scenicAttractions!.snapshot());
                setHud((h) => ({
                  ...h,
                  money: game.ledger.money,
                  toast: `🎆 滴！夜场门票验票通过！正在观赏「${spec.name}」3D 漫天烟花秀！`,
                }));
              } else if (spec.actionKind === "speedboat" || spec.actionKind === "yacht") {
                const boatName = spec.actionKind === "yacht" ? "维港豪华游艇" : "海湾豪华快艇";
                if (game.vehicle?.driving) game.vehicle.exit();
                const waterOrigin = spotGpsOrigin ?? locs.pier;
                const wy = game.groundHeightAt ? game.groundHeightAt(waterOrigin.x, waterOrigin.z) : 0;
                game.vehicle?.boardAtPose(waterOrigin.x, waterOrigin.z, 0, boatName);
                game.scenicPhysicalWorld?.setMarineBuoyCourseActive(true, { x: waterOrigin.x, y: wy, z: waterOrigin.z });
                if (exp) {
                  game.scenicPhysicalWorld?.activateCheckpoints(
                    spec.id,
                    { x: waterOrigin.x, y: wy, z: waterOrigin.z },
                    exp.steps,
                    [],
                    false,
                  );
                }
                setHud((h) => ({ ...h, money: game.ledger.money, toast: `🚤 滴！船票检票通过！已在「${spec.name}」真实海域起航，驾驶穿越前方 3 座发光水上航标门完成巡游！` }));
              }
            };

            setScenicModalOpen(false);
            const skipQueue = annualPassOwned || useVip || spec.queueSec <= 0;
            if (skipQueue) {
              setHud((h) => ({
                ...h,
                money: game.ledger.money,
                toast: totalCost > 0
                  ? `⚡ 已购票 ¥${totalCost}（VIP 免排队通道），正在快速过闸机…`
                  : `💳 年卡/免费通道免排队，直接进入「${spec.name}」！`,
              }));
              launchAttraction();
              return;
            }
            // Realistic turnstile queue wait before entering the park/ride
            if (ticketQueueTimerRef.current !== null) window.clearInterval(ticketQueueTimerRef.current);
            setTicketQueueState({
              spec,
              remainingSec: spec.queueSec,
              totalSec: spec.queueSec,
              peopleAhead: spec.queuePeople,
            });
            setHud((h) => ({
              ...h,
              money: game.ledger.money,
              toast: `🎟️ 已购「${spec.name}」门票 ¥${totalCost}，正在闸机口排队检票（约 ${spec.queueSec} 秒）…`,
            }));
            ticketQueueTimerRef.current = window.setInterval(() => {
              setTicketQueueState((prev) => {
                if (!prev) return null;
                if (prev.remainingSec <= 1) {
                  if (ticketQueueTimerRef.current !== null) {
                    window.clearInterval(ticketQueueTimerRef.current);
                    ticketQueueTimerRef.current = null;
                  }
                  launchAttraction();
                  return null;
                }
                return { ...prev, remainingSec: prev.remainingSec - 1 };
              });
            }, 1000);
          }}
          onLifeAction={(action) => {
            const game = gameRef.current;
            if (!game?.scenicAttractions) return;
            const res = game.scenicAttractions.triggerLifeAction(action, game.playerActor?.group);
            if (res.hungerDelta > 0) game.needs.eat();
            if (res.energyDelta > 0) game.needs.rest();
            game.needs.enjoy(0, res.moodDelta);
            if (action === "dance_street") {
              game.playerActor?.playGesture?.("cheer");
            } else if (action === "meditate") {
              game.playerActor?.playGesture?.("sit");
            } else if (action === "selfie_pose") {
              game.playerActor?.playGesture?.("wave");
            }
            setScenicSnap(game.scenicAttractions.snapshot());
            setScenicModalOpen(false);
            setHud((h) => ({
              ...h,
              hunger: game.needs.hunger,
              energy: game.needs.energy,
              mood: game.needs.mood,
              toast: res.toast,
            }));
          }}
        />
      )}
      {activeUniqueScenic && SCENIC_UNIQUE_EXPERIENCES[activeUniqueScenic.spotId] && (() => {
        const exp = SCENIC_UNIQUE_EXPERIENCES[activeUniqueScenic.spotId]!;
        const alreadyStamped = scenicStamps.includes(exp.spotId);
        return (
          <div
            style={{
              position: "fixed",
              right: 16,
              top: 108,
              zIndex: 72,
              width: "min(310px, 88vw)",
              borderRadius: 14,
              background: "linear-gradient(160deg, rgba(15,23,42,0.92), rgba(30,41,59,0.90))",
              border: "1px solid rgba(250,204,21,0.45)",
              boxShadow: "0 14px 36px rgba(0,0,0,0.48)",
              backdropFilter: "blur(10px)",
              color: "#f8fafc",
              padding: "11px 13px",
              fontFamily: "system-ui, -apple-system, 'PingFang SC', sans-serif",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <div style={{ fontWeight: 800, fontSize: 13, color: "#fde047" }}>
                {exp.stampEmoji} {exp.gameplayTitle}
              </div>
              <button
                type="button"
                onClick={() => {
                  activeUniqueScenicRef.current = null;
                  setActiveUniqueScenic(null);
                  setScenicCheckpoints([]);
                  gameRef.current?.scenicPhysicalWorld?.clear();
                }}
                style={{ background: "rgba(255,255,255,0.12)", color: "#fff", border: "none", borderRadius: 8, padding: "2px 7px", cursor: "pointer", fontSize: 11 }}
              >
                ✕
              </button>
            </div>
            <div style={{ fontSize: 11, color: "rgba(226,232,240,0.82)", marginTop: 2, marginBottom: 8 }}>
              {exp.tagline}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {exp.steps.map((step, idx) => {
                const done = activeUniqueScenic.doneSteps.includes(step.id);
                const cp = scenicCheckpoints.find((c) => c.stepId === step.id);
                let liveHint = "实景体验中…";
                if (done) {
                  liveHint = "✅ 已达成";
                } else if (cp) {
                  liveHint = `📍 距光柱 ${cp.distM}m`;
                } else if (scenicSnap.rideMode === "ferris") {
                  liveHint = `🎡 ${scenicSnap.rideAltitudeM}m`;
                } else if (scenicSnap.rideMode === "coaster") {
                  liveHint = `🎢 ${scenicSnap.rideSpeedKmh}km/h`;
                } else if (scenicSnap.rideMode === "hiking" || scenicSnap.rideMode === "cable_car") {
                  liveHint = `⛰️ ${scenicSnap.hikeProgressPct}%`;
                } else if (scenicSnap.rideMode === "bungee") {
                  liveHint = `🪂 ${scenicSnap.rideSpeedKmh}km/h`;
                } else if (scenicSnap.rideMode === "cruise") {
                  liveHint = `🛥️ ${scenicSnap.cruiseProgressPct ?? 0}%`;
                } else if (scenicSnap.rideMode === "swimming") {
                  liveHint = `🏊 ${scenicSnap.swimDistanceM ?? 0}m`;
                } else if (scenicSnap.fishingPhase !== "idle") {
                  liveHint = scenicSnap.fishingPhase === "bite" ? "⚡ 咬钩快提竿!" : "🎣 等鱼咬钩…";
                } else if (scenicSnap.entryPhase !== "none") {
                  liveHint = "🎫 过闸验票中…";
                }
                return (
                  <div
                    key={step.id}
                    style={{
                      textAlign: "left",
                      padding: "6px 9px",
                      borderRadius: 9,
                      border: done ? "1px solid rgba(34,197,94,0.55)" : "1px solid rgba(250,204,21,0.32)",
                      background: done ? "rgba(34,197,94,0.18)" : "rgba(15,23,42,0.72)",
                      color: done ? "#bbf7d0" : "#f8fafc",
                      fontSize: 11.5,
                      fontWeight: 700,
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <span>{step.icon} {idx + 1}. {step.label}</span>
                    <span style={{ fontSize: 10.5, color: done ? "#86efac" : "#fde047", whiteSpace: "nowrap" }}>{liveHint}</span>
                  </div>
                );
              })}
            </div>
            <div style={{ fontSize: 10.5, color: "#93c5fd", marginTop: 7, display: "flex", justifyContent: "space-between" }}>
              <span>{alreadyStamped ? `🏅 已获「${exp.stampTitle}」` : `🎁 完成后获「${exp.stampTitle}」+¥${exp.rewardYuan}`}</span>
              <span>{scenicStamps.length}/{ALL_GBA_SCENIC_SPOTS.length}</span>
            </div>
          </div>
        );
      })()}
      {constructionModalOpen && (
        <ConstructionModal
          regionId={regionId}
          sites={constructionSites}
          money={hud.money}
          onClose={() => setConstructionModalOpen(false)}
          onSwitchCity={(targetRegion) => {
            setConstructionModalOpen(false);
            window.location.hash = `#world2?region=${targetRegion}`;
            window.location.reload();
          }}
          onTeleport={(site) => {
            const game = gameRef.current;
            const standX = site.x + Math.sin(site.yaw) * (site.halfL + 5.5);
            const standZ = site.z + Math.cos(site.yaw) * (site.halfL + 5.5);
            game?.teleportTo?.(standX, standZ);
            setConstructionModalOpen(false);
            setHud((h) => ({ ...h, toast: `⚡ 已抵达「${site.name}」施工现场` }));
          }}
          onNavigate={(site) => {
            setWaypoint({ name: site.name, x: site.x, z: site.z });
            setConstructionModalOpen(false);
            setHud((h) => ({ ...h, toast: `📍 已设为导航目的地：${site.name}（可开启 L4 自动驾驶前往）` }));
          }}
          onInspect={(site) => {
            const game = gameRef.current;
            if (!game?.constructionZones) return;
            const res = game.constructionZones.advanceSite(site.id, 15);
            game.ledger.credit(680 + res.dividend);
            const pos = game.playerActor?.group.position ?? { x: 0, z: 0 };
            setConstructionSites(game.constructionZones.getSites({ x: pos.x, z: pos.z }));
            setHud((h) => ({
              ...h,
              money: game.ledger.money,
              toast: res.dividend > 0
                ? `👷 完成安全巡检 +¥680，且工程竣工分红 +¥${res.dividend}！`
                : `👷 完成「${site.name}」安全巡检 · 进度 ${res.progress}% · 薪酬 +¥680`,
            }));
          }}
          onDeliver={(site) => {
            const game = gameRef.current;
            if (!game?.constructionZones) return;
            const res = game.constructionZones.advanceSite(site.id, 25);
            game.ledger.credit(1280 + res.dividend);
            const pos = game.playerActor?.group.position ?? { x: 0, z: 0 };
            setConstructionSites(game.constructionZones.getSites({ x: pos.x, z: pos.z }));
            setHud((h) => ({
              ...h,
              money: game.ledger.money,
              toast: res.dividend > 0
                ? `🚛 建材送达 +¥1,280，且工程竣工分红 +¥${res.dividend}！`
                : `🚛 完成「${site.name}」建材调运 · 进度 ${res.progress}% · 薪酬 +¥1,280`,
            }));
          }}
          onInvest={(site) => {
            const game = gameRef.current;
            if (!game?.constructionZones) return;
            if (!game.ledger.debit(3000)) {
              setHud((h) => ({ ...h, toast: "资金不足 ¥3,000，无法入股" }));
              return;
            }
            if (game.constructionZones.investInSite(site.id)) {
              const pos = game.playerActor?.group.position ?? { x: 0, z: 0 };
              setConstructionSites(game.constructionZones.getSites({ x: pos.x, z: pos.z }));
              setHud((h) => ({
                ...h,
                money: game.ledger.money,
                toast: `💰 已入股「${site.name}」¥3,000，竣工后自动分红 ¥4,800！`,
              }));
            }
          }}
        />
      )}
      <World3DLabelsOverlay
        enabled={show3DLabels && !mapView && !atlasOpen && !photoFraming && !hud.inside}
        getCamera={() => gameRef.current?.scene?.camera ?? null}
        getPlayerPos={() => {
          const p = gameRef.current?.playerActor?.group.position;
          return p ? { x: p.x, z: p.z } : null;
        }}
        getCity={() => gameRef.current?.city ?? null}
      />
      <StreetRadar route={guide.path} waypoint={waypoint} expanded={atlasOpen || mapView} onToggle={() => openAtlas(true)} />
      {!mapView && !atlasOpen && !mobileUi && !searchExpanded && !searchFocus && !searchQuery.trim() && (
        <CareerTrackerPill
          state={careerState}
          collapsed={careerCollapsed}
          onToggleCollapse={() => setCareerCollapsed((v) => !v)}
          onGuideToObjective={() => {
            const cur = careerState.currentMilestone;
            if (!cur) return;
            if (cur.guideKind === "office") {
              openLegacyPanel("gigs");
            } else if (cur.guideKind === "metro") {
              setMetroDestination(null);
              setMetroMapOpen(true);
            } else if (cur.guideKind === "drive") {
              const v = gameRef.current?.vehicle;
              if (v) {
                if (!v.driving) v.tryEnter();
                const on = v.setAutopilot(true);
                setHud((h) => ({ ...h, driving: v.driving, autopilot: on, toast: "🤖 已启动 L4 智驾巡城，沿真实道路行驶 150 米即可达成主线！" }));
              }
            } else if (cur.guideKind === "home") {
              setHomeOpen(true);
            } else {
              openLegacyPanel("tasks");
            }
          }}
        />
      )}
      {waypoint && !atlasOpen && !mapView && !passengerStatus && <section className="world2-route-guide" style={{ maxWidth: "min(96vw, 860px)", gap: 10 }} aria-label="到目的地的路线">
        <div style={{ flex: "0 1 175px", minWidth: 0, overflow: "hidden" }}>
          <strong style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{waypoint.name}</strong>
          <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {guide.status || remaining || "规划中"}
            {guide.etaSec && guide.etaSec > 30 ? ` · 约 ${Math.max(1, Math.round(guide.etaSec / 60))} 分钟` : ""}
          </span>
        </div>
        <div className="world2-route-actions">
          {guideMode === "drive" && (
            <button
              type="button"
              title="切换路线策略：最快 / 避堵 / 最短"
              onClick={() => {
                const next: RouteStrategy = routeStrategy === "fastest" ? "avoid_congestion" : routeStrategy === "avoid_congestion" ? "shortest" : "fastest";
                setRouteStrategy(next);
                setHud((h) => ({ ...h, toast: next === "fastest" ? "⚡ 路线策略：时间最快（主干道优先 + 避堵）" : next === "avoid_congestion" ? "🚦 路线策略：躲避拥堵（实时路况绕行）" : "📏 路线策略：距离最短" }));
              }}
              style={{ color: "#fde047", borderColor: "rgba(250,204,21,0.35)" }}
            >
              {routeStrategy === "fastest" ? "⚡最快" : routeStrategy === "avoid_congestion" ? "🚦避堵" : "📏最短"}
            </button>
          )}
          <button
            type="button"
            title={guideMode === "drive" ? "切换为步行路线" : "切换为驾车路线"}
            onClick={() => setGuideMode((m) => (m === "drive" ? "walk" : "drive"))}
          >
            {guideMode === "drive" ? "🚗" : "🚶"}
          </button>
          <button
            type="button"
            title="手动自驾 AR 导航（地面青色箭头指引 + 实时路况/距离）"
            style={{ background: "linear-gradient(135deg, #0ea5e9, #0284c7)", color: "#fff", borderColor: "rgba(125,211,252,0.55)", fontWeight: 800 }}
            onClick={() => {
              const g = gameRef.current;
              if (!g?.vehicle) return;
              if (g.interiors?.inside) {
                setHud((h) => ({ ...h, toast: "请先走出室内再自驾导航" }));
                return;
              }
              setGuideMode("drive");
              const v = g.vehicle;
              if (!v.driving) {
                const pos = { x: livePose.x, y: 0, z: livePose.z };
                if (v.nearestDistance(pos) > 4.2) {
                  v.selectType(v.vehicleName);
                }
                v.tryEnter();
              }
              v.setAutopilot(false);
              setHud((h) => ({
                ...h,
                driving: v.driving,
                autopilot: false,
                toast: `🚗 自驾 AR 导航已开启 · 沿地面青色导航箭头驾驶前往「${waypoint.name}」`,
              }));
            }}
          >🚗 自驾</button>
          <button
            type="button"
            style={{ background: "linear-gradient(135deg, #00acc1, #0077b6)", color: "#fff", borderColor: "rgba(0,240,255,0.55)", fontWeight: 800 }}
            onClick={() => {
              const g = gameRef.current;
              if (!g?.vehicle) return;
              if (g.interiors?.inside) {
                setHud((h) => ({ ...h, toast: "请先走出室内，再启用 L4 自动驾驶" }));
                return;
              }
              setGuideMode("drive");
              const v = g.vehicle;
              if (!v.driving) {
                const pos = { x: livePose.x, y: 0, z: livePose.z };
                if (v.nearestDistance(pos) > 4.2) {
                  v.selectType(v.vehicleName);
                }
                v.tryEnter();
              }
              const ok = v.setAutopilot(true);
              setHud((h) => ({
                ...h,
                driving: v.driving,
                autopilot: ok,
                toast: ok
                  ? `🤖 L4 智驾领航已启动 · 正在自驾前往「${waypoint.name}」（按 P 或方向键随时接管）`
                  : "请先走到开阔道路旁再启动自驾领航",
              }));
            }}
          >🤖 智驾</button>
          <button
            type="button"
            title="8合1公共交通编排（公交/地铁/大巴/城轨/火车/高铁/轮渡/飞机）"
            style={{ background: "linear-gradient(135deg, #2563eb, #1d4ed8)", color: "#fff", borderColor: "rgba(147,197,253,0.55)", fontWeight: 800 }}
            onClick={() => setTransitPlannerTarget({ name: waypoint.name, x: waypoint.x, z: waypoint.z })}
          >🚆 乘车</button>
          <button
            type="button"
            style={{ background: "linear-gradient(135deg, #f59e0b, #ea580c)", color: "#fff", borderColor: "rgba(255,220,150,0.6)", fontWeight: 800 }}
            onClick={() => {
              travelRef.current?.(waypoint.x, waypoint.z);
              setWaypoint(null);
              (document.activeElement as HTMLElement | null)?.blur();
              setHud((h) => ({ ...h, toast: `⚡ 已直达：${waypoint.name}` }));
            }}
          >⚡ 直达</button>
          {hud.driving && (carpoolRide ? (
            <span
              style={{
                background: "linear-gradient(135deg, rgba(16,185,129,0.28), rgba(5,150,105,0.34))",
                border: "1px solid rgba(52,211,153,0.55)",
                color: "#a7f3d0",
                fontWeight: 700,
                fontSize: 12,
                padding: "4px 9px",
                borderRadius: 999,
                whiteSpace: "nowrap",
              }}
            >🙋 顺风车·{carpoolRide.passengerName} 剩 {Math.max(0.1, (carpoolRide.targetDistM - carpoolRide.drivenM) / 1000).toFixed(1)} km · ¥{carpoolRide.fare}</span>
          ) : (
            <button
              type="button"
              onClick={startCarpoolPickup}
              title="沿途搭载顺风车乘客赚取车费"
              style={{
                background: "linear-gradient(135deg, #10b981, #059669)",
                color: "#fff",
                fontWeight: 700,
                border: "none",
              }}
            >🙋 顺风车</button>
          ))}
          {(remaining === "已偏离路线" || guide.status === "未找到连通路线" || guide.status === "部分路网暂不可用") &&
            <button type="button" onClick={() => setGuideVersion((value) => value + 1)}>重算</button>}
          <button type="button" aria-label="清除导航标记" onClick={() => setWaypoint(null)}>×</button>
        </div>
      </section>}
      {hud.driving && carpoolOffer && !atlasOpen && !mapView && (
        <div
          role="dialog"
          aria-label="顺风车乘客上车请求"
          style={{
            position: "fixed",
            top: 72,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 42,
            display: "flex",
            alignItems: "center",
            gap: 12,
            padding: "10px 14px",
            borderRadius: 14,
            background: "rgba(15, 23, 42, 0.92)",
            border: "1px solid rgba(52, 211, 153, 0.55)",
            boxShadow: "0 10px 28px rgba(0, 0, 0, 0.45)",
            color: "#f8fafc",
            fontSize: 13,
          }}
        >
          <span>
            🙋 <strong>{carpoolOffer.passengerName}</strong>（{carpoolOffer.role}）请求顺路搭车 · 顺路 {(carpoolOffer.targetDistM / 1000).toFixed(1)} km · 车费 <strong style={{ color: "#34d399" }}>¥{carpoolOffer.fare}</strong>
          </span>
          <button
            type="button"
            onClick={acceptCarpoolOffer}
            style={{
              padding: "5px 12px",
              borderRadius: 999,
              border: "none",
              background: "linear-gradient(135deg, #10b981, #059669)",
              color: "#fff",
              fontWeight: 800,
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >✅ 允许上车</button>
          <button
            type="button"
            onClick={declineCarpoolOffer}
            style={{
              padding: "5px 10px",
              borderRadius: 999,
              border: "1px solid rgba(255,255,255,0.22)",
              background: "rgba(255,255,255,0.08)",
              color: "#cbd5e1",
              fontWeight: 700,
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >❌ 婉拒</button>
        </div>
      )}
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
          <StreetDetailMap region={regionId} player={avSnap.flightPosition ? { ...avSnap.flightPosition, yaw: avSnap.flightPosition.yaw + Math.PI } : livePose} waypoint={waypoint} route={guide.path} onMark={setWaypoint} onTeleport={(target) => {
            travelRef.current?.(target.x, target.z);
            setWaypoint(null);
            closeAtlas();
            (document.activeElement as HTMLElement | null)?.blur();
            setHud((h) => ({ ...h, toast: `⚡ 已瞬移直达：${target.name}` }));
          }} />
          <form className="world2-atlas-search" onSubmit={(event) => {
            event.preventDefault();
            if (mapMatches[0]) { locateMapPlace(mapMatches[0]); closeAtlas(); }
          }}>
            <input aria-label="在街道地图搜索" placeholder={`搜索${GBA_REGION_NAMES[regionId]}道路或地点`} value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)} />
            {hasSearch && <div className="world2-atlas-matches">
              {mapMatches.slice(0, 8).map((place) => <div key={`${place.name}:${place.x}:${place.z}`} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <button type="button" style={{ flex: 1 }} onClick={() => {
                  locateMapPlace(place); closeAtlas();
                }}>{place.name}<small>{Math.round(Math.hypot(place.x - livePose.x, place.z - livePose.z))} 米</small></button>
                <button type="button" style={{ flexShrink: 0, background: "linear-gradient(135deg, #f59e0b, #ea580c)", color: "#fff", fontWeight: 700, padding: "4px 10px", borderRadius: 8 }} onClick={() => {
                  travelRef.current?.(place.x, place.z);
                  setWaypoint(null);
                  setSearchQuery("");
                  closeAtlas();
                  (document.activeElement as HTMLElement | null)?.blur();
                  setHud((h) => ({ ...h, toast: `⚡ 已直达：${place.name}` }));
                }}>⚡ 过去</button>
              </div>)}
              {!mapMatches.length && <span>{cityNamesFailed ? "全城地名暂不可用" : cityNames ? "未找到此地点" : "正在加载地名…"}</span>}
            </div>}
          </form>
        </div> : atlasView === "bay" ? <div className="world2-atlas-body">
          <BayOverview region={regionId} cities={INTERCITY_DESTINATIONS} onTravel={(id, travelMode) => {
            const destination = INTERCITY_DESTINATIONS.find((item) => item.id === id);
            if (!destination) return;
            closeAtlas();
            if (travelMode?.id === "planner") {
              setTransitPlannerTarget({ name: destination.name, x: destination.x, z: destination.z });
              return;
            }
            const game = gameRef.current;
            const fare = travelMode?.fare ?? destination.fare;
            if (game && fare > 0 && game.ledger.money >= fare) {
              game.ledger.debit(fare);
            }
            if (travelMode && travelMode.etaMin > 0) {
              hourRef.current = (hourRef.current + travelMode.etaMin / 60) % 24;
            }
            const meta = loadMeta();
            bump(meta, "rides", 1);
            saveMeta(meta);
            if (isCrossBorderRoute(regionId, destination.id) && beginBorderCrossing(regionId, destination)) {
              setWaypoint(null);
              return;
            }
            setRegionId(destination.id);
            travelRef.current?.(destination.x, destination.z);
            setWaypoint(null);
            const label = travelMode ? `${travelMode.icon} ${travelMode.label}` : `🚄 ${destination.mode}`;
            const etaText = travelMode && travelMode.etaMin > 0 ? ` · 约 ${travelMode.etaMin} 分钟` : "";
            const fareText = game && game.ledger.money >= 0 && fare > 0 ? ` · 票价 ¥${fare}` : "";
            setHud((h) => ({
              ...h,
              money: game?.ledger.money ?? h.money,
              toast: `${label}已抵达 ${destination.name}${etaText}${fareText}`,
            }));
          }} />
        </div> : <div className="world2-atlas-body">
          <div ref={regionalCanvasHost} className="world2-atlas-canvas" />
          <div className="world2-detail-map-tools">
            <button type="button" aria-label="切换等距微缩沙盘倾角" title="切换 45° 微缩沙盘 / 垂直俯瞰" onClick={() => {
              const scene = gameRef.current?.scene;
              if (!scene) return;
              const tilted = (scene.getMapTilt?.() ?? 0.035) < 0.3;
              scene.setMapTilt?.(tilted ? 0.62 : 0.035, tilted ? -0.58 : 0);
              applyDioramaPatch({ dioramaActive: tilted });
            }}>🏝️</button>
            <button type="button" aria-label="放大俯瞰地图" onClick={() => {
              const scene = gameRef.current?.scene;
              if (scene) scene.setMapZoom(scene.getMapZoom() * 1.4);
            }}>＋</button>
            <button type="button" aria-label="缩小俯瞰地图" onClick={() => {
              const scene = gameRef.current?.scene;
              if (scene) scene.setMapZoom(scene.getMapZoom() / 1.4);
            }}>－</button>
          </div>
          <div className="world2-detail-map-key">拖动旋转沙盘 · 滚轮缩放 · 🤖 无人车 / 🚌 公交 / ⛴ 游船 / 🌫️ 海雾实时动态</div>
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
      {hud.driving && hud.autopilot && !mapView && (
        <aside aria-label="L4 自动驾驶智驾仪表盘" style={{ position: "absolute", left: "50%", bottom: 76, transform: "translateX(-50%)", zIndex: 31, display: "flex", alignItems: "center", gap: 10, padding: "7px 14px", borderRadius: 999, background: "rgba(7, 17, 29, 0.9)", color: "#e6f7ff", border: "1.5px solid #00f0ff", boxShadow: "0 0 22px rgba(0, 240, 255, 0.35)", fontSize: 12, fontWeight: 800, pointerEvents: "auto" }}>
          <span style={{ color: "#00f0ff" }}>🤖 {hud.autopilotLabel}</span>
          <span>⚡ {Math.round(hud.speedKmh)} km/h</span>
          {hud.autopilotRemainingM > 0 && <span>📍 剩余 {hud.autopilotRemainingM} m</span>}
          <span style={{ color: "#88e5ff", fontSize: 11 }}>激光雷达 + 视觉全向感知中</span>
          <button type="button" onClick={() => {
            gameRef.current?.vehicle?.setAutopilot(false);
            setHud((h) => ({ ...h, autopilot: false, toast: "🛞 已手动接管车辆方向盘" }));
          }} style={{ padding: "3px 9px", borderRadius: 999, border: "1px solid rgba(255,255,255,0.3)", background: "rgba(255,255,255,0.14)", color: "white", fontSize: 11, fontWeight: 800, cursor: "pointer" }}>接管 (P)</button>
        </aside>
      )}
      {cinematicView && <div aria-hidden="true" style={{ position: "absolute", inset: 0, zIndex: 5, pointerEvents: "none", background: "radial-gradient(ellipse 115% 95% at 50% 45%, transparent 58%, rgba(3,8,15,.30) 100%), linear-gradient(180deg, rgba(5,10,18,.10), transparent 16%, transparent 84%, rgba(5,10,18,.14))" }} />}
      {dioramaConfig.dioramaActive && mapView && (
        <>
          <div aria-hidden="true" style={{ position: "absolute", inset: 0, zIndex: 6, pointerEvents: "none", background: `radial-gradient(ellipse 92% 72% at 50% 50%, transparent 48%, rgba(8,18,32,${0.38 * dioramaConfig.tiltShiftStrength}) 100%), linear-gradient(180deg, rgba(16,28,46,${0.42 * dioramaConfig.tiltShiftStrength}) 0%, transparent 22%, transparent 78%, rgba(12,22,38,${0.45 * dioramaConfig.tiltShiftStrength}) 100%)` }} />
          <aside aria-label="3D 微缩动态沙盘实时遥测" style={{ position: "absolute", left: 14, bottom: 74, zIndex: 31, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, padding: "8px 12px", borderRadius: 16, background: "rgba(9, 17, 28, 0.88)", color: "#e8f4ff", border: "1px solid rgba(0, 240, 255, 0.36)", boxShadow: "0 10px 28px rgba(0,0,0,0.35)", fontSize: 12, fontWeight: 700, pointerEvents: "auto" }}>
            <span style={{ color: "#00f0ff", fontWeight: 900 }}>🏝️ {GBA_REGION_NAMES[regionId]} 3D 微缩动态沙盘</span>
            <span>🤖 无人车 ×{Math.max(4, Math.round(10 * dioramaConfig.fleetDensity))}</span>
            <span>🚌 观光巴 ×{Math.max(2, Math.round(5 * dioramaConfig.fleetDensity))}</span>
            <span>⛴ 游船 ×{Math.max(2, Math.round(4 * dioramaConfig.fleetDensity))}</span>
            <span>🌫️ 平流海雾 {Math.round(dioramaConfig.seaFogDensity * 100)}%</span>
            <button type="button" onClick={() => {
              gameRef.current?.livingDiorama?.dispatchRoboTaxiAt({ x: livePose.x, z: livePose.z });
              setHud((h) => ({ ...h, toast: "🤖 已调度湾区 RoboTaxi 无人驾驶车队向当前坐标集结巡航！" }));
            }} style={{ padding: "4px 9px", borderRadius: 10, border: "1px solid #00f0ff", background: "rgba(0,240,255,0.16)", color: "#88f7ff", fontWeight: 800, cursor: "pointer" }}>🤖 调度无人车</button>
            <button type="button" onClick={() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "k" }))} style={{ padding: "4px 9px", borderRadius: 10, border: "1px solid #ffb74d", background: "rgba(255,183,77,0.16)", color: "#ffe082", fontWeight: 800, cursor: "pointer" }}>🎆 沙盘礼花</button>
            <button type="button" onClick={() => setDioramaModalOpen(true)} style={{ padding: "4px 9px", borderRadius: 10, border: "1px solid rgba(255,255,255,0.3)", background: "rgba(255,255,255,0.12)", color: "white", fontWeight: 800, cursor: "pointer" }}>🎛️ 参数化资产工坊</button>
            <button type="button" onClick={toggleDioramaSandbox} style={{ padding: "4px 9px", borderRadius: 10, border: 0, background: "#e94228", color: "white", fontWeight: 800, cursor: "pointer" }}>返回街景 ×</button>
          </aside>
        </>
      )}

      {/* 1.0 navigation rails: collapsible by default so the 3D viewport stays clean like GTA 6, while keeping every 1.0 entry point accessible for players and tests. */}
      <nav aria-label="1.0 功能入口" className="world2-feature-rail" style={{ position: "absolute", left: 8, top: mobileUi ? 190 : "clamp(150px, 20vh, 210px)", zIndex: 29, display: railsExpanded ? "grid" : "none", gap: 5, pointerEvents: "auto" }}>
        {([
          ["🧭", "做什么", () => openLegacyPanel("tasks")],
          ["🎭", "人生", () => openLegacyPanel("lifepaths")],
          ["🚶", "出行", () => setNavOpen((open) => !open)],
          ["💼", "零工", () => openLegacyPanel("gigs")],
          ["🎉", "组局", () => openLegacyPanel("parties")],
          ["🎫", "集章", () => openLegacyPanel("stamps")],
          ["✨", "商店", () => openLegacyPanel("store")],
          ["👤", accountToken() ? "账号" : "登录", () => setStoreAccountOpen(true)],
        ] as const).map(([icon, label, onClick]) => <button key={label} type="button" aria-label={label} onClick={onClick} style={worldRailButton}><span>{icon}</span><small>{label}</small></button>)}
      </nav>
      <nav aria-label="1.0 社区入口" className="world2-feature-rail" style={{ position: "absolute", right: 8, top: mobileUi ? 190 : "clamp(150px, 20vh, 210px)", zIndex: 29, display: railsExpanded ? "grid" : "none", gap: 5, pointerEvents: "auto" }}>
        {([
          ["📍", "地点", () => { if (hud.card?.real) setPlaceSpot(hud.card.real); else if (hud.card?.city) setCitySpot(hud.card.city); else setCityTransitOpen(true); }],
          ["🏘️", "动态", () => openLegacyPanel("feed")],
          ["🧑‍🤝‍🧑", "街坊", () => openLegacyPanel("locals")],
          ["💬", "聊天", () => openLegacyPanel("chat")],
          ["🏆", "排行", () => openLegacyPanel("ranks")],
          ["📖", "图鉴", () => openLegacyPanel("guide")],
        ] as const).map(([icon, label, onClick]) => <button key={label} type="button" aria-label={label} onClick={onClick} style={worldRailButton}><span>{icon}</span><small>{label}</small></button>)}
      </nav>

      {/* Floating Expand-HUD pill when top bar is collapsed (works in both normal & fullscreen modes) */}
      {hudCollapsed && (
        <div
          style={{
            position: "absolute",
            right: 14,
            top: 10,
            zIndex: 45,
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          <button
            type="button"
            aria-label="展开顶部按钮"
            title="一键展开顶部按钮与状态栏"
            onClick={() => setHudCollapsed(false)}
            style={{
              height: 34,
              padding: "0 12px",
              borderRadius: 999,
              border: "1px solid rgba(56,189,248,0.5)",
              background: "rgba(10, 16, 26, 0.78)",
              color: "#f8fafc",
              fontSize: 12,
              fontWeight: 800,
              cursor: "pointer",
              boxShadow: "0 4px 14px rgba(0,0,0,0.28)",
            }}
          >
            👁️ 展开按钮
          </button>
          {fullscreen && (
            <button
              type="button"
              aria-label="退出全屏"
              title="退出全屏 (Esc)"
              onClick={() => {
                if (typeof document !== "undefined" && document.fullscreenElement) {
                  void document.exitFullscreen().catch(() => {});
                }
                setFullscreen(false);
              }}
              style={{
                height: 34,
                padding: "0 12px",
                borderRadius: 999,
                border: "1px solid rgba(255,255,255,0.24)",
                background: "rgba(10, 16, 26, 0.72)",
                color: "#f8fafc",
                fontSize: 12,
                fontWeight: 800,
                cursor: "pointer",
              }}
            >
              ⛶ 退出全屏
            </button>
          )}
        </div>
      )}

      {/* GTA 6 / Genshin Immersive Floating Glass Top Bar (Zero solid white strip — visible in both normal & fullscreen, collapsible in 1 click) */}
      <div hidden={hudCollapsed} style={{ position: "absolute", inset: "0 0 auto", zIndex: 30, pointerEvents: "none", color: "#f8fafc" }}>
        <div style={{ padding: "10px 14px", display: "flex", alignItems: "center", gap: 8, pointerEvents: "none" }}>
          {/* Left: Single Translucent Floating Status Pill */}
          <div style={{ position: "relative", pointerEvents: "auto", display: "inline-flex", alignItems: "center", gap: 8, padding: "6px 13px", borderRadius: 999, background: "rgba(10, 16, 26, 0.72)", border: "1px solid rgba(255,255,255,0.16)", fontSize: 12, fontWeight: 800, boxShadow: "0 4px 18px rgba(0,0,0,0.22)", flexShrink: 0 }}>
            <button type="button" aria-label="玩家状态" onClick={() => openLegacyPanel("tasks")} style={{ border: 0, background: "transparent", color: "#f8fafc", fontWeight: 900, cursor: "pointer", padding: 0, font: "inherit" }}>
              第{gameDay}天 {String(Math.floor(hourRef.current)).padStart(2,"0")}:{String(Math.floor((hourRef.current % 1) * 60)).padStart(2,"0")}
            </button>
            <button
              type="button"
              aria-label="打开大湾区11城跨城地图"
              title="点击打开大湾区 11 城跨城地图"
              onClick={() => openAtlas("bay")}
              style={{
                border: "1px solid rgba(250, 204, 21, 0.42)",
                background: "rgba(255, 255, 255, 0.1)",
                color: "#fef08a",
                borderRadius: 999,
                padding: "2px 9px",
                fontSize: 11,
                fontWeight: 900,
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              📍 {GBA_REGION_NAMES[regionId]}
            </button>
            <button
              type="button"
              title={liveSyncEnabled ? "当前：真实大湾区北京时间与实时天气（点击切换为自由游戏昼夜）" : "当前：自由游戏昼夜与手动天气（点击切换为同步真实时间与天气）"}
              onClick={() => {
                const next = !liveSyncEnabled;
                setLiveSyncEnabled(next);
                setHud((h) => ({
                  ...h,
                  toast: next
                    ? `🌐 已切换为「真实模式」：同步${GBA_REGION_NAMES[regionId]}实时北京时间与真实天气`
                    : "⏩ 已切换为「自由模式」：加速昼夜循环，可在功能菜单自由切换白天/黄昏/夜晚/雨天",
                }));
              }}
              style={{
                border: `1px solid ${liveSyncEnabled ? "rgba(56,189,248,0.45)" : "rgba(255,255,255,0.18)"}`,
                background: liveSyncEnabled ? "rgba(2,132,199,0.28)" : "rgba(255,255,255,0.08)",
                color: liveSyncEnabled ? "#bae6fd" : "#cbd5e1",
                borderRadius: 999,
                padding: "2px 8px",
                fontSize: 11,
                fontWeight: 800,
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              {liveSyncEnabled
                ? (liveWeather && liveWeather.region === regionId
                  ? `🌐 实时 ${liveWeather.emoji}${liveWeather.tempC}°C`
                  : "🌐 实时天气")
                : `⏩ 自由 ${rainView ? "🌧️" : nightView ? "🌙" : "☀️"}`}
            </button>
            <span style={{ opacity: 0.3 }}>|</span>
            <button
              type="button"
              title={playerHp < 100 ? "点击急救包扎 (+45 HP · ¥30)" : "生命值满血"}
              onClick={() => {
                const g = gameRef.current;
                if (!g || playerHpRef.current >= 100 || wastedRef.current) return;
                if (!g.ledger.debit(30)) {
                  setHud((h) => ({ ...h, toast: "余额不足 ¥30，无法购买急救包扎" }));
                  return;
                }
                const nextHp = Math.min(100, playerHpRef.current + 45);
                playerHpRef.current = nextHp;
                setPlayerHp(nextHp);
                setBleedFlash(0);
                setHud((h) => ({ ...h, money: g.ledger.money, toast: `🩹 已止血包扎 (+45 HP · 当前 ${nextHp}/100 · -¥30)` }));
              }}
              style={{ border: 0, background: "transparent", padding: 0, font: "inherit", color: playerHp <= 30 ? "#fda4af" : "#f8fafc", cursor: playerHp < 100 ? "pointer" : "default" }}
            >
              ❤️ {playerHp}
            </button>
            <span title="钱包" style={{ color: "#fde047" }}>💰 ¥{hud.money.toLocaleString()}</span>
            {!mobileUi && <span title="精力" style={{ color: "#93c5fd" }}>⚡ {Math.round(hud.energy)}</span>}
            {!mobileUi && <span title="心情" style={{ color: "#86efac" }}>😊 {Math.round(hud.mood)}</span>}
          </div>

          {lawHud.wantedStars > 0 && (
            <button type="button" onClick={() => setEmergencyOpen(true)} title={lawHud.wantedReason ?? "警方通缉中"} style={{ pointerEvents: "auto", border: "1px solid #ef4444", background: "rgba(35,10,13,0.92)", color: "#ffda44", fontWeight: 900, fontSize: 12, padding: "5px 11px", borderRadius: 999, cursor: "pointer", flexShrink: 0 }}>
              {lawHud.militaryActiveCount > 0 ? "🪖" : "🚓"} {"★".repeat(lawHud.wantedStars)}{"☆".repeat(5 - lawHud.wantedStars)} {lawHud.evadeRemainingSec}s
            </button>
          )}
          {lawHud.fireActive && (
            <button type="button" onClick={() => dispatchFiretruckRef.current()} style={{ pointerEvents: "auto", border: "1px solid #ff6b1a", background: "rgba(124,45,18,0.92)", color: "#fed7aa", cursor: "pointer", fontSize: 12, fontWeight: 900, padding: "5px 11px", borderRadius: 999, flexShrink: 0 }}>
              {lawHud.fireEngineDispatched ? `🚒 灭火中 ${lawHud.fireRemainingSec}s` : "🔥 叫 119"}
            </button>
          )}
          {lawHud.ambulanceActive && (
            <span style={{ pointerEvents: "auto", border: "1px solid #22c55e", background: "rgba(20,83,45,0.92)", color: "#bbf7d0", fontWeight: 900, fontSize: 12, padding: "5px 11px", borderRadius: 999, flexShrink: 0 }}>
              🚑 120 {lawHud.ambulanceEtaSec > 0 ? `${lawHud.ambulanceEtaSec}s` : "急救中"}
            </span>
          )}

          <span style={{ flex: 1 }} />

          {/* Right: Clean top bar (Quality Dropdown, Search, Scenic, Phone, Fullscreen, All-in-One Toolbox) */}
          <div style={{ pointerEvents: "auto", display: "inline-flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
            <div style={{ position: "relative" }}>
              <button
                type="button"
                aria-label="画质设置"
                aria-expanded={qualityMenuOpen}
                title="选择画质档位"
                onClick={(e) => {
                  e.currentTarget.blur();
                  setQualityMenuOpen((v) => !v);
                }}
                style={{
                  height: 34, padding: "0 11px", borderRadius: 999,
                  border: graphicsQuality === "supreme" ? "1px solid rgba(244,114,182,0.75)" : graphicsQuality === "ultra" ? "1px solid rgba(251,191,36,0.6)" : "1px solid rgba(255,255,255,0.18)",
                  background: graphicsQuality === "supreme" ? "rgba(131, 24, 67, 0.85)" : graphicsQuality === "ultra" ? "rgba(120, 53, 15, 0.82)" : "rgba(10, 16, 26, 0.72)",
                  color: "#f8fafc", fontSize: 12, fontWeight: 800, cursor: "pointer",
                  boxShadow: "0 4px 14px rgba(0,0,0,0.22)",
                }}
              >
                {graphicsQuality === "performance" ? "⚡ 流畅" : graphicsQuality === "balanced" ? "⚖️ 标准" : graphicsQuality === "high" ? "🎨 高清" : graphicsQuality === "supreme" ? "👑 至臻" : "✨ 极致"} ▾
              </button>
              {qualityMenuOpen && (
                <div
                  role="menu"
                  aria-label="画质列表"
                  style={{
                    position: "absolute", top: 40, right: 0, width: 214, zIndex: 120,
                    background: "rgba(12, 18, 28, 0.96)", backdropFilter: "blur(12px)",
                    border: "1px solid rgba(148,163,184,0.28)", borderRadius: 12,
                    padding: 6, display: "flex", flexDirection: "column", gap: 4,
                    boxShadow: "0 14px 36px rgba(0,0,0,0.45)",
                  }}
                >
                  {([
                    ["performance", "⚡ 流畅", "0.85× 渲染 · 关闭阴影"],
                    ["balanced", "⚖️ 标准", "动态分辨率 · 阴影开启"],
                    ["high", "🎨 高清", "1.5× Retina · 阴影开启"],
                    ["ultra", "✨ 极致", "1.5× Retina · 全阴影 · 满血高帧"],
                    ["supreme", "👑 至臻", "2.0× 原生 Retina · 动态稳帧"],
                  ] as const).map(([id, title, sub]) => {
                    const active = graphicsQuality === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={active}
                        onClick={() => {
                          applyGraphicsQuality(id);
                          setQualityMenuOpen(false);
                        }}
                        style={{
                          display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8,
                          padding: "7px 10px", borderRadius: 8, textAlign: "left", cursor: "pointer",
                          border: active ? "1px solid rgba(56,189,248,0.65)" : "1px solid transparent",
                          background: active ? "rgba(14,116,144,0.34)" : "transparent",
                          color: "#f8fafc",
                        }}
                      >
                        <div>
                          <div style={{ fontSize: 12.5, fontWeight: 800, lineHeight: 1.25 }}>{title}</div>
                          <div style={{ fontSize: 10.5, color: "#94a3b8", marginTop: 2 }}>{sub}</div>
                        </div>
                        {active && <span style={{ color: "#38bdf8", fontWeight: 900, fontSize: 13 }}>✓</span>}
                      </button>
                    );
                  })}
                  <div style={{ borderTop: "1px solid rgba(148,163,184,0.2)", marginTop: 2, paddingTop: 4 }}>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !ultraBloomOn;
                        setUltraBloomOn(next);
                        gameRef.current?.scene2?.setBloomStrength?.(next ? 0.24 : 0);
                        setHud((h) => ({ ...h, toast: next ? "✨ 已开启电影泛光 Bloom（拍照/夜景大片模式）" : "⚡ 已关闭电影泛光 Bloom · 恢复满血 90–120 FPS！" }));
                      }}
                      style={{
                        width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8,
                        padding: "7px 10px", borderRadius: 8, textAlign: "left", cursor: "pointer",
                        border: ultraBloomOn ? "1px solid rgba(250,204,21,0.65)" : "1px solid rgba(148,163,184,0.22)",
                        background: ultraBloomOn ? "rgba(250,204,21,0.16)" : "rgba(255,255,255,0.04)",
                        color: "#f8fafc",
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 12, fontWeight: 800 }}>✨ 电影泛光 Bloom</div>
                        <div style={{ fontSize: 10, color: "#94a3b8", marginTop: 1 }}>默认关保高帧 · 拍照可开</div>
                      </div>
                      <span style={{ fontSize: 11, fontWeight: 800, color: ultraBloomOn ? "#facc15" : "#64748b" }}>
                        {ultraBloomOn ? "开" : "关"}
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>
            {!(searchExpanded || searchFocus || searchQuery.trim()) && (
              <button
                type="button"
                aria-label={railCopy.search}
                title={`搜索${GBA_REGION_NAMES[regionId]}街道、建筑或站点`}
                onClick={() => {
                  setSearchExpanded(true);
                  setSearchFocus(true);
                  window.setTimeout(() => searchInputRef.current?.focus(), 0);
                }}
                style={{ height: 34, padding: "0 12px", borderRadius: 999, border: "1px solid rgba(255,255,255,0.18)", background: "rgba(10, 16, 26, 0.72)", color: "#f8fafc", fontSize: 12, fontWeight: 800, cursor: "pointer", boxShadow: "0 4px 14px rgba(0,0,0,0.22)" }}
              >
                🔍 搜索
              </button>
            )}

            <button
              type="button"
              aria-label="湾区景区与自由生活"
              title="过山车 / 摩天轮 / 世界之窗室内剧场 / 钓鱼 / 游泳 / 坐船 / 吃饭喝酒等自由动作"
              onClick={() => {
                setScenicSnap(
                  gameRef.current?.scenicAttractions?.snapshot() ?? {
                    rideMode: "none",
                    entryPhase: "none",
                    heldTicket: null,
                    queueAheadCount: 0,
                    rideSpeedKmh: 0,
                    rideAltitudeM: 0,
                    hikeProgressPct: 0,
                    hikePeakName: "",
                    hikeSummitReached: false,
                    hikeSlopeDeg: 0,
                    hikeFreeRoam: false,
                    fishingPhase: "idle",
                    activeLifeAction: null,
                    tipsyLevel: 0,
                  },
                );
                setScenicModalOpen((v) => !v);
                setConstructionModalOpen(false);
                setCharacterStudioOpen(false);
                setDockExpanded(false);
              }}
              style={{ height: 34, padding: "0 12px", borderRadius: 999, border: scenicModalOpen ? "1px solid rgba(56,189,248,0.8)" : "1px solid rgba(255,255,255,0.18)", background: scenicModalOpen ? "rgba(14,116,144,0.88)" : "rgba(10, 16, 26, 0.72)", color: "#f8fafc", fontSize: 12, fontWeight: 800, cursor: "pointer", boxShadow: "0 4px 14px rgba(0,0,0,0.22)" }}
            >
              🎡 景区
            </button>

            <button
              type="button"
              aria-label="飞行运动"
              title="客机 / 直升机 / 飞行汽车 / 无人机 / 滑板 / 轮滑 / 冲浪 / 篮足乒羽"
              onClick={() => {
                setAviationModalOpen((v) => !v);
                setScenicModalOpen(false);
                setConstructionModalOpen(false);
                setCharacterStudioOpen(false);
                setDockExpanded(false);
              }}
              style={{ height: 34, padding: "0 12px", borderRadius: 999, border: aviationModalOpen || avSnap.mode !== "none" ? "1px solid rgba(56,189,248,0.9)" : "1px solid rgba(255,255,255,0.18)", background: aviationModalOpen || avSnap.mode !== "none" ? "rgba(2,132,199,0.88)" : "rgba(10, 16, 26, 0.72)", color: "#f8fafc", fontSize: 12, fontWeight: 800, cursor: "pointer", boxShadow: "0 4px 14px rgba(0,0,0,0.22)" }}
            >
              🚁 飞行·运动
            </button>

            <button
              type="button"
              aria-label="手机"
              title="打开手机（任务 / 职业 / 市场 / 聊天 / 账号）"
              onClick={() => openLegacyPanel("phone")}
              style={{ height: 34, padding: "0 12px", borderRadius: 999, border: "1px solid rgba(255,255,255,0.18)", background: "rgba(10, 16, 26, 0.72)", color: "#f8fafc", fontSize: 12, fontWeight: 800, cursor: "pointer", boxShadow: "0 4px 14px rgba(0,0,0,0.22)" }}
            >
              📱 手机
            </button>

            <button
              type="button"
              aria-label={fullscreen ? "退出全屏" : "全屏显示"}
              title={fullscreen ? "退出全屏 (Esc)" : "切换全屏显示"}
              onClick={() => {
                if (typeof document !== "undefined") {
                  if (document.fullscreenElement) {
                    void document.exitFullscreen().catch(() => {});
                    setFullscreen(false);
                  } else {
                    void document.documentElement.requestFullscreen?.().catch(() => {});
                    setFullscreen(true);
                  }
                } else {
                  setFullscreen((v) => !v);
                }
              }}
              style={{ width: 34, height: 34, borderRadius: 999, border: fullscreen ? "1px solid rgba(56,189,248,0.85)" : "1px solid rgba(255,255,255,0.18)", background: fullscreen ? "rgba(2,132,199,0.75)" : "rgba(10, 16, 26, 0.72)", color: "#f8fafc", fontSize: 14, fontWeight: 800, cursor: "pointer", boxShadow: "0 4px 14px rgba(0,0,0,0.22)", display: "grid", placeItems: "center" }}
            >
              ⛶
            </button>

            <button
              type="button"
              aria-label="一键收起顶部按钮"
              title="一键收起顶部按钮与状态栏"
              onClick={() => { setHudCollapsed(true); setDockExpanded(false); setPartialMenuOpen(false); }}
              style={{ height: 34, padding: "0 10px", borderRadius: 999, border: "1px solid rgba(255,255,255,0.18)", background: "rgba(10, 16, 26, 0.72)", color: "#f8fafc", fontSize: 12, fontWeight: 800, cursor: "pointer", boxShadow: "0 4px 14px rgba(0,0,0,0.22)" }}
            >
              ▲ 收起
            </button>

            {/* Unified All-in-One Toolbox Dropdown */}
            <div style={{ position: "relative", display: "inline-flex", alignItems: "center", flexShrink: 0 }}>
              <button
                type="button"
                aria-label={dockExpanded ? "收起全部功能" : "展开全部功能"}
                aria-expanded={dockExpanded}
                onClick={() => { setDockExpanded((v) => !v); setPartialMenuOpen(false); }}
                style={{
                  height: 34,
                  padding: "0 13px",
                  borderRadius: 999,
                  border: "1px solid rgba(255,255,255,0.24)",
                  background: dockExpanded ? "rgba(15, 23, 42, 0.96)" : "rgba(15, 23, 42, 0.82)",
                  color: "#ffffff",
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: "pointer",
                  boxShadow: "0 4px 14px rgba(0,0,0,0.24)",
                }}
              >
                {dockExpanded ? "✕ 收起" : "🧰 功能 ▾"}
              </button>

            {dockExpanded && (
              <div
                className="world2-control-dock"
                aria-label="世界快捷功能"
                style={{
                  position: "absolute",
                  right: 0,
                  top: "calc(100% + 8px)",
                  width: 348,
                  maxWidth: "calc(100vw - 24px)",
                  maxHeight: "78vh",
                  overflowY: "auto",
                  zIndex: 60,
                  padding: "12px",
                  borderRadius: 16,
                  background: "rgba(252,249,242,0.98)",
                  color: "#1e293b",
                  border: "1px solid #d9cbb3",
                  boxShadow: "0 14px 36px rgba(15,23,42,0.22)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                {(() => {
                  const chip = (active = false): React.CSSProperties => ({
                    ...navModeButtonStyle(active),
                    padding: "7px 6px",
                    fontSize: 12,
                    whiteSpace: "nowrap",
                    textAlign: "center",
                    justifyContent: "center",
                  });
                  return (
                    <>
                      <div>
                        <div style={{ fontSize: 11, fontWeight: 800, color: "#786f63", marginBottom: 6 }}>出行与地图</div>
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
                          <button type="button" onClick={() => { openAtlas(); setDockExpanded(false); }} style={chip(atlasOpen || mapView)}>🗺️ 大地图</button>
                          <button type="button" onClick={() => { setMetroDestination(null); setMetroMapOpen(true); setDockExpanded(false); }} style={chip(false)}>🚇 地铁网</button>
                          <button type="button" onClick={() => { setPlacesMapOpen(true); setDockExpanded(false); }} style={chip(false)}>📍 景点图</button>
                          <button type="button" onClick={() => { setNavOpen(true); setDockExpanded(false); }} style={chip(navOpen)}>🧭 导航</button>
                          <button type="button" onClick={() => { setVehicleMenuOpen(true); setDockExpanded(false); }} style={chip(vehicleMenuOpen)}>🚘 选豪车</button>
                          <button type="button" onClick={onStowVehicle} style={chip(false)}>🅿️ 收起座驾</button>
                          <button type="button" onClick={() => { setDioramaModalOpen(true); setDockExpanded(false); }} style={chip(dioramaConfig.dioramaActive)}>🏝️ 沙盘</button>
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: 11, fontWeight: 800, color: "#786f63", marginBottom: 6 }}>角色、造型与玩法</div>
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
                          <button type="button" onClick={() => { openLegacyPanel("lifepaths"); setDockExpanded(false); }} style={chip(false)}>{activeLifePath.emoji} 身份职业</button>
                          <button type="button" onClick={() => { setCharacterStudioMode("profile"); setCharacterStudioOpen((v) => !v); setConstructionModalOpen(false); setDockExpanded(false); }} style={chip(characterStudioOpen)}>🪪 {playerProfile.name} · 档案/捏脸</button>
                          <button type="button" onClick={() => { setInteriorDirectoryOpen((v) => !v); setDockExpanded(false); }} style={chip(interiorDirectoryOpen)}>🏛️ 39套室内</button>
                          <button type="button" onClick={() => { setHomeDesignerOpen(true); setDockExpanded(false); }} style={chip(homeDesignerOpen)}>📐 家居设计</button>
                          <button type="button" onClick={() => { const game = gameRef.current; const pos = game?.playerActor?.group.position ?? { x: 0, z: 0 }; setConstructionSites(game?.constructionZones?.getSites({ x: pos.x, z: pos.z }) ?? []); setConstructionModalOpen((v) => !v); setDockExpanded(false); }} style={chip(constructionModalOpen)}>🏗️ 施工旧改</button>
                          <button type="button" onClick={() => {
                            const glCanvas = document.querySelector("canvas");
                            if (!glCanvas) return;
                            try {
                              const out = document.createElement("canvas");
                              out.width = 1200;
                              out.height = 780;
                              const ctx = out.getContext("2d")!;
                              ctx.fillStyle = "#f8fafc";
                              ctx.fillRect(0, 0, out.width, out.height);
                              ctx.drawImage(glCanvas, 24, 24, 1152, 628);
                              ctx.fillStyle = "#0f172a";
                              ctx.font = "bold 30px 'PingFang SC', 'Microsoft YaHei', sans-serif";
                              const spotLabel = gameRef.current?.interiors?.current?.name ?? "实景街区漫游";
                              ctx.fillText(`📍 粤港澳大湾区 · ${GBA_REGION_NAMES[regionId]} · ${spotLabel}`, 32, 704);
                              ctx.fillStyle = "#475569";
                              ctx.font = "20px 'PingFang SC', 'Microsoft YaHei', sans-serif";
                              ctx.fillText(`湾区人生 2.0（11城3D实景开放世界） · 资产 ¥${hud.money.toLocaleString()} · ${new Date().toLocaleDateString("zh-CN")}`, 32, 744);
                              const url = out.toDataURL("image/png");
                              const a = document.createElement("a");
                              a.href = url;
                              a.download = `bay-area-postcard-${regionId}.png`;
                              a.click();
                              setHud((h) => ({ ...h, toast: `📸 已保存「${GBA_REGION_NAMES[regionId]}」高清打卡明信片！` }));
                            } catch {
                              setHud((h) => ({ ...h, toast: "📸 打卡明信片生成失败，请重试" }));
                            }
                            setDockExpanded(false);
                          }} style={chip(false)}>📸 打卡明信片</button>
                          <button type="button" onClick={() => { setWeaponMenuOpen(true); setDockExpanded(false); }} style={chip(weaponMenuOpen)}>⚔️ 武器库</button>
                          <button type="button" onClick={() => { setFilmSetMenuOpen(true); setDockExpanded(false); }} style={chip(filmSetMenuOpen)}>🎬 25片场</button>
                          <button type="button" onClick={() => { openLegacyPanel("store"); setDockExpanded(false); }} style={chip(false)}>🛍️ 外观店</button>
                          <button type="button" onClick={() => { openLegacyPanel("tasks"); setDockExpanded(false); }} style={chip(false)}>📋 任务</button>
                          <button type="button" onClick={() => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "k" })); setDockExpanded(false); }} style={chip(false)}>🎆 放烟花</button>
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: 11, fontWeight: 800, color: "#786f63", marginBottom: 6 }}>社区、赚钱与多人</div>
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
                          <button type="button" onClick={() => { openLegacyPanel("gigs"); setDockExpanded(false); }} style={chip(false)}>💼 零工市场</button>
                          <button type="button" onClick={() => { openLegacyPanel("parties"); setDockExpanded(false); }} style={chip(false)}>🎉 组局派对</button>
                          <button type="button" onClick={() => { openLegacyPanel("chat"); setDockExpanded(false); }} style={chip(false)}>💬 街区聊天</button>
                          <button type="button" onClick={() => { openLegacyPanel("locals"); setDockExpanded(false); }} style={chip(false)}>👥 邻里互动</button>
                          <button type="button" onClick={() => { openLegacyPanel("feed"); setDockExpanded(false); }} style={chip(false)}>🏘️ 湾区动态</button>
                          <button type="button" onClick={() => { openLegacyPanel("stamps"); setDockExpanded(false); }} style={chip(false)}>🎫 11城集章</button>
                          <button type="button" onClick={() => { openLegacyPanel("ranks"); setDockExpanded(false); }} style={chip(false)}>🏆 排行榜</button>
                          <button type="button" onClick={() => { openLegacyPanel("career"); setDockExpanded(false); }} style={chip(false)}>🏢 招聘求职</button>
                          <button type="button" onClick={() => { setStoreAccountOpen(true); setDockExpanded(false); }} style={chip(false)}>👤 {accountToken() ? "我的账号" : "登录注册"}</button>
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: 11, fontWeight: 800, color: "#786f63", marginBottom: 6 }}>画质、时间与设置</div>
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 4, marginBottom: 6 }}>
                          {([
                            ["performance", "⚡ 流畅"],
                            ["balanced", "⚖️ 标准"],
                            ["high", "🎨 高清"],
                            ["ultra", "✨ 极致"],
                            ["supreme", "👑 至臻"],
                          ] as const).map(([id, label]) => (
                            <button
                              key={id}
                              type="button"
                              onClick={() => applyGraphicsQuality(id)}
                              style={chip(graphicsQuality === id)}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 5 }}>
                          <button type="button" onClick={() => timePresetRef.current(12)} style={chip(!nightView)}>☀️ 白天</button>
                          <button type="button" onClick={() => timePresetRef.current(17.7)} style={chip(false)}>🌇 黄昏</button>
                          <button type="button" onClick={() => timePresetRef.current(21)} style={chip(nightView)}>🌙 夜晚</button>
                          <button type="button" onClick={() => weatherToggleRef.current()} style={chip(rainView)}>
                            {liveSyncEnabled && liveWeather && liveWeather.region === regionId
                              ? `${liveWeather.emoji}${liveWeather.tempC}°`
                              : `🌦️ ${rainView ? "雨" : "晴"}`}
                          </button>
                          <button type="button" onClick={() => { setPartialMenuOpen(true); setDockExpanded(false); }} style={chip(partialMenuOpen)}>🏛️ 建筑</button>
                          <button type="button" onClick={() => setShow3DLabels((v) => !v)} style={chip(show3DLabels)}>{show3DLabels ? "🏷️ 标牌开" : "🏷️ 标牌关"}</button>
                          <button type="button" onClick={() => { const next = !audioEnabled; setAudioEnabled(next); setSound(next); }} style={chip(audioEnabled)}>{audioEnabled ? "🔊 音效" : "🔇 静音"}</button>
                          <button type="button" onClick={() => { setMusicOpen(true); setDockExpanded(false); }} style={chip(musicOpen)}>🎵 音乐</button>
                          <button type="button" onClick={() => { setControlsOpen(true); setDockExpanded(false); }} style={chip(controlsOpen)}>📹 镜头</button>
                          <button type="button" onClick={() => { setEmergencyOpen(true); setDockExpanded(false); }} style={{ ...chip(false), color: "#b91c1c", borderColor: "#fca5a5", background: "#fff1f2" }}>🚨 应急</button>
                          <button type="button" onClick={() => { setShowTouchStick((v) => !v); setDockExpanded(false); }} style={chip(showTouchStick)}>🕹️ 摇杆</button>
                          <button
                            type="button"
                            onClick={() => {
                              setDockExpanded(false);
                              if (typeof document !== "undefined") {
                                if (document.fullscreenElement) {
                                  void document.exitFullscreen().catch(() => {});
                                  setFullscreen(false);
                                } else {
                                  void document.documentElement.requestFullscreen?.().catch(() => {});
                                  setFullscreen(true);
                                }
                              } else {
                                setFullscreen((v) => !v);
                              }
                            }}
                            style={chip(fullscreen)}
                          >
                            ⛶ {fullscreen ? "退出全屏" : "全屏"}
                          </button>
                          <button type="button" onClick={() => { openLegacyPanel("guide"); setDockExpanded(false); }} style={chip(false)}>📖 指南</button>
                          <button type="button" onClick={() => { openLegacyPanel("menu"); setDockExpanded(false); }} style={chip(false)}>☰ 菜单</button>
                          {hud.insideRole === "home" && (
                            <button type="button" onClick={() => { setHomeOpen(true); setDockExpanded(false); }} style={chip(true)}>🛋 装修</button>
                          )}
                        </div>
                      </div>
                    </>
                  );
                })()}
              </div>
            )}

              {partialMenuOpen && (
                <div
                  style={{
                    position: "absolute",
                    top: 42,
                    right: 0,
                    width: 376,
                    maxWidth: "calc(100vw - 24px)",
                    maxHeight: "76vh",
                    overflowY: "auto",
                    overflowX: "hidden",
                    zIndex: 65,
                    borderRadius: 16,
                    border: "1px solid #dfd4c0",
                    background: "rgba(255,253,248,.98)",
                    boxShadow: "0 14px 32px rgba(0,0,0,.22)",
                    padding: "12px 14px",
                    color: "#24201c",
                    pointerEvents: "auto",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                    <span style={{ fontSize: 13, fontWeight: 900 }}>🏛️ 湾区建筑包管理（11城 · {totalLandmarkCount}座精建）</span>
                    <button
                      type="button"
                      aria-label="关闭建筑包管理"
                      onClick={() => setPartialMenuOpen(false)}
                      style={{ border: "none", background: "transparent", cursor: "pointer", fontSize: 13, fontWeight: 900, color: "#6b7280" }}
                    >✕</button>
                  </div>
                  <div style={{ fontSize: 11, lineHeight: 1.45, color: "#166534", background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 10, padding: "6px 9px", marginBottom: 8 }}>
                    ✅ <b>勾选城市即已实时加载进 3D 游戏！</b>下方「离线缓存」是将模型预存入<b>浏览器 Cache API</b> 加速离线秒开，不会在电脑下载目录生成文件。
                  </div>
                  <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
                    <button
                      type="button"
                      disabled={packDownloadState.active}
                      onClick={async () => {
                        setPackDownloadState({ active: true, target: "全量 11 城", pct: 0 });
                        await downloadAllCityPacks((pct, city) =>
                          setPackDownloadState({ active: true, target: city, pct }),
                        );
                        setEnabledCityPacks([...GBA_CITY_ORDER]);
                        setBuildingDisplayMode("full");
                        const nextCached = await inspectCachedCityPacks();
                        setCachedCityPacks(nextCached);
                        setPackDownloadState({ active: false, target: "", pct: 100 });
                        setHud((h) => ({ ...h, toast: "✅ 11城建筑包已全部离线缓存并实时启用进 3D 世界" }));
                      }}
                      style={{
                        flex: 1,
                        height: 32,
                        borderRadius: 999,
                        border: "none",
                        background: cityBuildingPacks.every((p) => Boolean(cachedCityPacks[p.region])) ? "#166534" : "#1f2937",
                        color: "#ffffff",
                        fontSize: 12,
                        fontWeight: 800,
                        cursor: packDownloadState.active ? "wait" : "pointer",
                      }}
                    >
                      {packDownloadState.active
                        ? `缓存中 ${packDownloadState.target} ${packDownloadState.pct}%`
                        : cityBuildingPacks.every((p) => Boolean(cachedCityPacks[p.region]))
                          ? `✅ 11城已离线缓存 (${formatPackSize(totalPackKb + Math.round((proBlocksManifest?.totalBytes ?? 0) / 1024))})`
                          : `⚡ 离线缓存全量 (${formatPackSize(totalPackKb + Math.round((proBlocksManifest?.totalBytes ?? 0) / 1024))})`}
                    </button>
                    <button
                      type="button"
                      disabled={packDownloadState.active}
                      title="清理浏览器已缓存的建筑模型"
                      onClick={async () => {
                        await clearCityPackCache();
                        const nextCached = await inspectCachedCityPacks();
                        setCachedCityPacks(nextCached);
                      }}
                      style={{
                        height: 32,
                        padding: "0 10px",
                        borderRadius: 999,
                        border: "1px solid #d9cbb3",
                        background: "#f7f1e3",
                        color: "#574c3d",
                        fontSize: 12,
                        fontWeight: 800,
                        cursor: "pointer",
                        whiteSpace: "nowrap",
                      }}
                    >🗑️ 清理</button>
                  </div>
                  {packDownloadState.active && (
                    <div style={{ height: 5, borderRadius: 999, background: "#e5dcc9", overflow: "hidden", marginBottom: 8 }}>
                      <div style={{ width: `${packDownloadState.pct}%`, height: "100%", background: "#d97706", transition: "width 120ms ease" }} />
                    </div>
                  )}
                  <div style={{ fontSize: 11, fontWeight: 800, color: "#6b5e4c", marginBottom: 5, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                    <span>按城市勾选展示（{enabledCityPacks.length}/11 城启用）</span>
                    <span style={{ color: "#15803d", whiteSpace: "nowrap" }}>
                      浏览器已缓存 {formatPackSize(
                        cityBuildingPacks.reduce((sum, p) => {
                          if (!cachedCityPacks[p.region]) return sum;
                          const proKb = Math.round((proBlocksManifest?.byRegion?.[p.region]?.bytes ?? 0) / 1024);
                          return sum + p.estimatedKb + proKb;
                        }, 0),
                      )}
                    </span>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 4, maxHeight: 220, overflowY: "auto", overflowX: "hidden", paddingRight: 2, marginBottom: 10 }}>
                    {cityBuildingPacks.map((pack) => {
                      const checked = enabledCityPacks.includes(pack.region);
                      const isCached = Boolean(cachedCityPacks[pack.region]);
                      return (
                        <div
                          key={pack.region}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 6,
                            minWidth: 0,
                            padding: "5px 7px",
                            borderRadius: 10,
                            background: checked ? "#fff8e8" : "#f6f2e8",
                            border: checked ? "1px solid #e5c687" : "1px solid transparent",
                            fontSize: 12,
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setBuildingDisplayMode("partial");
                              setEnabledCityPacks((prev) =>
                                e.target.checked
                                  ? [...new Set([...prev, pack.region])]
                                  : prev.filter((r) => r !== pack.region),
                              );
                            }}
                          />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontWeight: 800, display: "flex", alignItems: "center", gap: 4 }}>
                              <span>{pack.cityName}</span>
                              <span style={{ fontSize: 10, color: "#78716c", fontWeight: 700 }}>
                                {proBlocksManifest?.byRegion?.[pack.region]
                                  ? `${proBlocksManifest.byRegion[pack.region]!.buildings.toLocaleString()}栋 · ${formatPackSize(pack.estimatedKb + Math.round(proBlocksManifest.byRegion[pack.region]!.bytes / 1024))}`
                                  : `${pack.landmarkNames.length}座 · ${formatPackSize(pack.estimatedKb)}`}
                              </span>
                            </div>
                            <div style={{ fontSize: 10, color: "#78716c", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {pack.landmarkNames.join("、")}
                            </div>
                          </div>
                          {isCached ? (
                            <div style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                              <span style={{ fontSize: 10, fontWeight: 800, color: "#15803d", whiteSpace: "nowrap" }}>✅ 已存</span>
                              <button
                                type="button"
                                disabled={packDownloadState.active}
                                title={`卸载 ${pack.cityName} 本地离线缓存以释放空间`}
                                onClick={async () => {
                                  await clearCityPackCache(pack.region);
                                  const nextCached = await inspectCachedCityPacks();
                                  setCachedCityPacks(nextCached);
                                  setHud((h) => ({ ...h, toast: `🗑️ 已卸载【${pack.cityName}】本地离线建筑包，释放存储空间` }));
                                }}
                                style={{
                                  height: 22,
                                  padding: "0 7px",
                                  borderRadius: 999,
                                  border: "1px solid #fca5a5",
                                  background: "#fff1f2",
                                  color: "#b91c1c",
                                  fontSize: 10,
                                  fontWeight: 800,
                                  cursor: "pointer",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                卸载
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={packDownloadState.active}
                              onClick={async () => {
                                setPackDownloadState({ active: true, target: pack.cityName, pct: 0 });
                                await downloadCityPack(pack.region, (pct) =>
                                  setPackDownloadState({ active: true, target: pack.cityName, pct }),
                                );
                                setEnabledCityPacks((prev) => [...new Set([...prev, pack.region])]);
                                const nextCached = await inspectCachedCityPacks();
                                setCachedCityPacks(nextCached);
                                setPackDownloadState({ active: false, target: "", pct: 100 });
                              }}
                              style={{
                                height: 24,
                                padding: "0 8px",
                                borderRadius: 999,
                                border: "1px solid #d4b886",
                                background: "#ffffff",
                                color: "#92400e",
                                fontSize: 11,
                                fontWeight: 800,
                                cursor: "pointer",
                                whiteSpace: "nowrap",
                              }}
                            >⚡ 缓存</button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <div style={{ borderTop: "1px solid #e6dcc8", paddingTop: 8, display: "grid", gap: 6, fontSize: 12, fontWeight: 700 }}>
                    <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={partialLayers.proBlocks}
                        onChange={(e) => setPartialLayers((p) => ({ ...p, proBlocks: e.target.checked }))}
                      />
                      <span>
                        🚀 高阶 1:1 烘焙街区包
                        {proBlocksManifest ? `（${proBlocksManifest.totalBuildings.toLocaleString()}栋真实轮廓 · ${(proBlocksManifest.totalBytes / 1024 / 1024).toFixed(1)} MB）` : ""}
                      </span>
                    </label>
                    <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={partialLayers.landmarks}
                        onChange={(e) => setPartialLayers((p) => ({ ...p, landmarks: e.target.checked }))}
                      />
                      <span>1:1 精建地标名楼（{totalLandmarkCount}座）</span>
                    </label>
                    <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={partialLayers.kitBuildings}
                        onChange={(e) => setPartialLayers((p) => ({ ...p, kitBuildings: e.target.checked }))}
                      />
                      <span>全湾区创维风写实幕墙大楼</span>
                    </label>
                    <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={partialLayers.rooftopSigns}
                        onChange={(e) => setPartialLayers((p) => ({ ...p, rooftopSigns: e.target.checked }))}
                      />
                      <span>大厦楼顶白色发光字招牌</span>
                    </label>
                    <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={partialLayers.shopSigns}
                        onChange={(e) => setPartialLayers((p) => ({ ...p, shopSigns: e.target.checked }))}
                      />
                      <span>街铺中文霓虹招牌</span>
                    </label>
                  </div>
                  <div style={{ borderTop: "1px solid #e6dcc8", marginTop: 8, paddingTop: 8 }}>
                    <div style={{ fontSize: 11, fontWeight: 800, color: "#6b5e4c", marginBottom: 5 }}>
                      📥 一键导入自定义 1:1 建筑（永久保存，免改代码）
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <label style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, fontWeight: 700 }}>
                        <span>高度</span>
                        <input
                          type="number"
                          min={8}
                          max={600}
                          value={customGlbHeightM}
                          onChange={(e) => setCustomGlbHeightM(Math.max(8, Math.min(600, Number(e.target.value) || 60)))}
                          style={{ width: 52, height: 26, borderRadius: 6, border: "1px solid #d4c5ab", padding: "0 4px", fontSize: 11 }}
                        />
                        <span>m</span>
                      </label>
                      <input
                        ref={customGlbInputRef}
                        type="file"
                        accept=".glb,.gltf"
                        style={{ display: "none" }}
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = "";
                          if (!file) return;
                          await importCustomGlbRef.current(file, customGlbHeightM);
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => customGlbInputRef.current?.click()}
                        style={{
                          flex: 1,
                          height: 28,
                          borderRadius: 999,
                          border: "1px solid #d9a441",
                          background: "#fff8e6",
                          color: "#7c4a03",
                          fontSize: 11,
                          fontWeight: 800,
                          cursor: "pointer",
                        }}
                      >选择 .glb 永久放到眼前</button>
                    </div>
                    {savedCustomGlbs.length > 0 && (
                      <div style={{ marginTop: 6, display: "grid", gap: 4, maxHeight: 110, overflowY: "auto" }}>
                        {savedCustomGlbs.map((item) => (
                          <div
                            key={item.id}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 6,
                              padding: "4px 6px",
                              borderRadius: 8,
                              background: "#f7f1e3",
                              fontSize: 11,
                            }}
                          >
                            <span style={{ flex: 1, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              🏢 {item.name} ({item.heightM}m)
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                travelRef.current?.(item.x, item.z + 32);
                                setPartialMenuOpen(false);
                              }}
                              style={{ border: "none", borderRadius: 999, background: "#1f2937", color: "#fff", fontSize: 10, fontWeight: 800, padding: "2px 7px", cursor: "pointer" }}
                            >⚡ 去看</button>
                            <button
                              type="button"
                              title="删除此自定义建筑"
                              onClick={() => removeCustomGlbRef.current(item.id)}
                              style={{ border: "none", background: "transparent", color: "#b91c1c", fontSize: 11, fontWeight: 800, cursor: "pointer" }}
                            >🗑️</button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
        {(searchExpanded || searchFocus || searchQuery.trim()) && (
        <div
          style={{
            position: "relative",
            width: "min(440px, calc(100vw - 24px))",
            margin: "6px auto 0",
            borderRadius: 16,
            padding: "8px 10px",
            background: "rgba(15, 23, 42, 0.94)",
            color: "#f8fafc",
            border: "1px solid rgba(255, 255, 255, 0.16)",
            boxShadow: "0 14px 36px rgba(0, 0, 0, 0.42)",
            pointerEvents: "auto",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <input
              ref={searchInputRef}
              id="world2-place-search"
              name="world2-place-search"
              autoComplete="off"
              aria-label={railCopy.search}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onFocus={() => setSearchFocus(true)}
              onBlur={() => {
                setSearchFocus(false);
                if (!searchQuery.trim()) setSearchExpanded(false);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setSearchFocus(false);
                  setSearchExpanded(false);
                  (e.currentTarget as HTMLInputElement).blur();
                  return;
                }
                if (e.key === "Enter" && mapMatches[0]) {
                  recordSearchHistory(mapMatches[0]);
                  selectSearchResult(mapMatches[0]);
                  setSearchExpanded(false);
                }
              }}
              placeholder={`🔍 搜索${GBA_REGION_NAMES[regionId]}街道、建筑、景区或站点`}
              style={{
                flex: 1,
                minWidth: 0,
                height: 36,
                borderRadius: 999,
                border: "1px solid rgba(255, 255, 255, 0.18)",
                background: "rgba(30, 41, 59, 0.92)",
                color: "#f8fafc",
                padding: "0 14px",
                fontSize: 13,
                outline: "none",
              }}
            />
            <button
              type="button"
              aria-label="收起搜索条"
              title="收起搜索条"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => {
                setSearchQuery("");
                setSearchFocus(false);
                setSearchExpanded(false);
                searchInputRef.current?.blur();
              }}
              style={{
                display: "grid",
                placeItems: "center",
                width: 34,
                height: 34,
                flexShrink: 0,
                borderRadius: 999,
                border: "1px solid rgba(255, 255, 255, 0.16)",
                background: "rgba(51, 65, 85, 0.85)",
                color: "#e2e8f0",
                fontSize: 13,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              ✕
            </button>
          </div>
          {searchFocus && !searchQuery.trim() && (() => {
            const regionHistory = searchHistory.filter((item) => item.region === regionId);
            const hotLandmarks = GBA_LANDMARK_SITES.filter((site) => site.region === regionId).slice(0, 6);
            return (
              <div
                style={{
                  marginTop: 8,
                  maxHeight: 320,
                  overflowY: "auto",
                  borderRadius: 12,
                  border: "1px solid rgba(255, 255, 255, 0.12)",
                  background: "rgba(15, 23, 42, 0.98)",
                  padding: 8,
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                {regionHistory.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 4, paddingBottom: 6, borderBottom: "1px solid rgba(255, 255, 255, 0.08)" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "2px 6px", fontSize: 11, fontWeight: 700, color: "#94a3b8" }}>
                      <span>🕒 最近搜索</span>
                      <button
                        type="button"
                        onPointerDown={(e) => e.preventDefault()}
                        onClick={clearSearchHistory}
                        style={{ background: "none", border: "none", color: "#38bdf8", fontSize: 11, fontWeight: 600, cursor: "pointer", padding: 0 }}
                      >
                        清空
                      </button>
                    </div>
                    {regionHistory.map((item, idx) => {
                      const liveSite = GBA_LANDMARK_SITES.find((s) => s.name === item.name);
                      const lx = liveSite ? liveSite.x : item.x;
                      const lz = liveSite ? liveSite.z + Math.min(48, (liveSite.span ?? 36) * 0.65 + 12) : item.z;
                      return (
                      <div key={`hist:${item.name}:${idx}`} style={{ display: "flex", alignItems: "center", gap: 6, borderRadius: 10, padding: "5px 6px", background: "rgba(30, 41, 59, 0.55)" }}>
                        <button
                          type="button"
                          onPointerDown={(e) => e.preventDefault()}
                          onClick={() => {
                            locateMapPlace({ name: item.name, x: liveSite ? liveSite.x : item.x, z: liveSite ? liveSite.z : item.z });
                            setSearchFocus(false);
                            setSearchExpanded(false);
                          }}
                          style={{ display: "flex", flex: 1, minWidth: 0, alignItems: "center", gap: 6, background: "none", border: "none", color: "#f1f5f9", textAlign: "left", cursor: "pointer", padding: 0 }}
                        >
                          <span style={{ fontSize: 13 }}>🕒</span>
                          <b style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 13, fontWeight: 600 }}>{item.name}</b>
                          <span style={{ flexShrink: 0, fontSize: 11, fontWeight: 700, color: "#38bdf8" }}>定位</span>
                        </button>
                        <button
                          type="button"
                          onPointerDown={(e) => e.preventDefault()}
                          onClick={() => {
                            setSearchFocus(false);
                            setSearchExpanded(false);
                            setTransitPlannerTarget({ name: item.name, x: liveSite ? liveSite.x : item.x, z: liveSite ? liveSite.z : item.z });
                          }}
                          title="8合1公共交通编排（公交/地铁/大巴/城轨/火车/高铁/轮渡/飞机）"
                          style={{ flexShrink: 0, borderRadius: 999, border: "none", background: "#2563eb", color: "#ffffff", padding: "4px 9px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                        >
                          🚆 乘车
                        </button>
                        <button
                          type="button"
                          onPointerDown={(e) => e.preventDefault()}
                          onClick={() => {
                            travelRef.current?.(lx, lz);
                            setWaypoint(null);
                            setSearchFocus(false);
                            setSearchExpanded(false);
                            (document.activeElement as HTMLElement | null)?.blur();
                            setHud((h) => ({ ...h, toast: `⚡ 已直达：${item.name}` }));
                          }}
                          style={{ flexShrink: 0, borderRadius: 999, border: "none", background: "linear-gradient(90deg, #f59e0b, #ea580c)", color: "#ffffff", padding: "4px 9px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                        >
                          ⚡ 过去
                        </button>
                      </div>
                      );
                    })}
                  </div>
                )}
                {hotLandmarks.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    <div style={{ padding: "2px 6px", fontSize: 11, fontWeight: 700, color: "#94a3b8" }}>★ {GBA_REGION_NAMES[regionId]}热门地标直达</div>
                    {hotLandmarks.map((site) => (
                      <div key={site.id} style={{ display: "flex", alignItems: "center", gap: 6, borderRadius: 10, padding: "5px 6px", background: "rgba(30, 41, 59, 0.55)" }}>
                        <button
                          type="button"
                          onPointerDown={(e) => e.preventDefault()}
                          onClick={() => {
                            recordSearchHistory({ name: site.name, x: site.x, z: site.z, kind: "building" });
                            locateMapPlace({ name: site.name, x: site.x, z: site.z });
                            setSearchFocus(false);
                            setSearchExpanded(false);
                          }}
                          style={{ display: "flex", flex: 1, minWidth: 0, alignItems: "center", gap: 6, background: "none", border: "none", color: "#f1f5f9", textAlign: "left", cursor: "pointer", padding: 0 }}
                        >
                          <span style={{ fontSize: 13 }}>🏛️</span>
                          <b style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 13, fontWeight: 600 }}>{site.name}</b>
                          <span style={{ flexShrink: 0, fontSize: 11, fontWeight: 700, color: "#38bdf8" }}>定位</span>
                        </button>
                        <button
                          type="button"
                          onPointerDown={(e) => e.preventDefault()}
                          onClick={() => {
                            recordSearchHistory({ name: site.name, x: site.x, z: site.z, kind: "building" });
                            setSearchFocus(false);
                            setSearchExpanded(false);
                            setTransitPlannerTarget({ name: site.name, x: site.x, z: site.z });
                          }}
                          title="8合1公共交通编排（公交/地铁/大巴/城轨/火车/高铁/轮渡/飞机）"
                          style={{ flexShrink: 0, borderRadius: 999, border: "none", background: "#2563eb", color: "#ffffff", padding: "4px 9px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                        >
                          🚆 乘车
                        </button>
                        <button
                          type="button"
                          onPointerDown={(e) => e.preventDefault()}
                          onClick={() => {
                            const targetZ = site.z + site.span * 0.6 + 6;
                            recordSearchHistory({ name: site.name, x: site.x, z: targetZ, kind: "building" });
                            travelRef.current?.(site.x, targetZ);
                            setWaypoint(null);
                            setSearchFocus(false);
                            setSearchExpanded(false);
                            (document.activeElement as HTMLElement | null)?.blur();
                            setHud((h) => ({ ...h, toast: `⚡ 已直达：${site.name}` }));
                          }}
                          style={{ flexShrink: 0, borderRadius: 999, border: "none", background: "linear-gradient(90deg, #f59e0b, #ea580c)", color: "#ffffff", padding: "4px 9px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                        >
                          ⚡ 过去
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}
          {searchFocus && searchQuery.trim() && (
            <div
              style={{
                marginTop: 8,
                maxHeight: 288,
                overflowY: "auto",
                borderRadius: 12,
                border: "1px solid rgba(255, 255, 255, 0.12)",
                background: "rgba(15, 23, 42, 0.98)",
                padding: 8,
                display: "flex",
                flexDirection: "column",
                gap: 4,
              }}
            >
              {mapMatches.length === 0 && (
                <p style={{ margin: 0, padding: "6px 8px", fontSize: 12, color: "#94a3b8" }}>
                  {cityNamesFailed ? "全城地名索引暂不可用" : cityNames ? `没找到「${searchQuery.trim()}」` : `正在查询${GBA_REGION_NAMES[regionId]}地名…`}
                </p>
              )}
              {mapMatches.slice(0, 12).map((place, i) => (
                <div key={`${place.kind}:${place.name}:${i}`} style={{ display: "flex", alignItems: "center", gap: 6, borderRadius: 10, padding: "5px 6px", background: "rgba(30, 41, 59, 0.55)" }}>
                  <button
                    type="button"
                    onPointerDown={(e) => e.preventDefault()}
                    onClick={() => {
                      recordSearchHistory(place);
                      selectSearchResult(place);
                      setSearchExpanded(false);
                    }}
                    style={{ display: "flex", flex: 1, minWidth: 0, alignItems: "center", gap: 6, background: "none", border: "none", color: "#f1f5f9", textAlign: "left", cursor: "pointer", padding: 0 }}
                  >
                    <span style={{ fontSize: 13 }}>{place.kind === "station" ? "🚇" : place.kind === "road" ? "🛣️" : place.kind === "building" ? "🏢" : "📍"}</span>
                    <b style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 13, fontWeight: 600 }}>{place.name}</b>
                    <span style={{ flexShrink: 0, fontSize: 11, fontWeight: 700, color: "#38bdf8" }}>{place.kind === "station" ? "线网" : "定位"}</span>
                  </button>
                  <button
                    type="button"
                    onPointerDown={(e) => e.preventDefault()}
                    onClick={() => {
                      recordSearchHistory(place);
                      setSearchQuery("");
                      setSearchFocus(false);
                      setSearchExpanded(false);
                      setTransitPlannerTarget({ name: place.name, x: place.x, z: place.z });
                    }}
                    title="8合1公共交通编排（公交/地铁/大巴/城轨/火车/高铁/轮渡/飞机）"
                    style={{ flexShrink: 0, borderRadius: 999, border: "none", background: "#2563eb", color: "#ffffff", padding: "4px 9px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                  >
                    🚆 乘车
                  </button>
                  <button
                    type="button"
                    onPointerDown={(e) => e.preventDefault()}
                    onClick={() => {
                      recordSearchHistory(place);
                      travelRef.current?.(place.x, place.z);
                      setWaypoint(null);
                      setSearchQuery("");
                      setSearchFocus(false);
                      setSearchExpanded(false);
                      (document.activeElement as HTMLElement | null)?.blur();
                      setHud((h) => ({ ...h, toast: `⚡ 已直达：${place.name}` }));
                    }}
                    style={{ flexShrink: 0, borderRadius: 999, border: "none", background: "linear-gradient(90deg, #f59e0b, #ea580c)", color: "#ffffff", padding: "4px 9px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                  >
                    ⚡ 过去
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
        )}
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
          : !mapView && !nearAirportTerminal && !waypoint && hud.streetName && <div className="world2-current-street" aria-label="当前道路">{hud.streetName}</div>}
      </div>

      {/* Minimalist Collapsible Driving Cockpit Control Pad */}
      {hud.driving && !mapView && (
        <div
          aria-label="驾驶舱操控台"
          style={{
            position: "absolute",
            right: 14,
            bottom: "max(16px, env(safe-area-inset-bottom))",
            zIndex: 35,
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-end",
            gap: 8,
          }}
        >
          {cockpitControlsOpen && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end", padding: "6px 8px", borderRadius: 14, background: "rgba(8,13,20,0.88)", border: "1px solid rgba(255,255,255,0.16)", boxShadow: "0 8px 24px rgba(0,0,0,0.4)" }}>
              <button
                type="button"
                title={`切换远光/近光/关灯 (${formatKeyLabel(keyBindings.headlights)})`}
                onClick={vehicleControls.headlights}
                style={{
                  padding: "6px 10px", borderRadius: 10, border: "1px solid rgba(255,255,255,0.2)", cursor: "pointer", fontSize: 12, fontWeight: 800,
                  background: headlightMode === "high" ? "#2563eb" : headlightMode === "low" ? "#d97706" : "rgba(30,41,59,0.9)", color: "#fff",
                }}
              >
                {headlightMode === "high" ? "🔦 远光" : headlightMode === "low" ? "💡 近光" : "🌑 关灯"} <kbd>{formatKeyLabel(keyBindings.headlights)}</kbd>
              </button>
              <button
                type="button"
                title={`开关雨刮器 (${formatKeyLabel(keyBindings.wipers)})`}
                onClick={vehicleControls.wipers}
                style={{
                  padding: "6px 10px", borderRadius: 10, border: "1px solid rgba(255,255,255,0.2)", cursor: "pointer", fontSize: 12, fontWeight: 800,
                  background: wipersOn ? "#0891b2" : "rgba(30,41,59,0.9)", color: "#fff",
                }}
              >
                🌧️ 雨刮 <kbd>{formatKeyLabel(keyBindings.wipers)}</kbd>
              </button>
              <button
                type="button"
                title={`开关主驾车门动效 (${formatKeyLabel(keyBindings.driverDoor)})`}
                onClick={vehicleControls.driverDoor}
                style={{
                  padding: "6px 10px", borderRadius: 10, border: "1px solid rgba(255,255,255,0.2)", cursor: "pointer", fontSize: 12, fontWeight: 800,
                  background: doorOpen ? "#7c3aed" : "rgba(30,41,59,0.9)", color: "#fff",
                }}
              >
                🚪 {doorOpen ? "关门" : "开门"} <kbd>{formatKeyLabel(keyBindings.driverDoor)}</kbd>
              </button>
              <button
                type="button"
                title={`一键将车辆脱困拖回最近柏油车道 (${formatKeyLabel(keyBindings.vehicleRecovery)})`}
                onClick={vehicleControls.vehicleRecovery}
                style={{ padding: "6px 10px", borderRadius: 10, border: "1px solid rgba(56,189,248,0.45)", cursor: "pointer", fontSize: 12, fontWeight: 800, background: "rgba(14,116,144,0.92)", color: "#e0f2fe" }}
              >
                🛟 脱困上路 <kbd>{formatKeyLabel(keyBindings.vehicleRecovery)}</kbd>
              </button>
              <button
                type="button"
                title={`鸣笛喇叭 / 特种车任务 (${formatKeyLabel(keyBindings.horn)})`}
                onClick={vehicleControls.horn}
                style={{ padding: "6px 10px", borderRadius: 10, border: "1px solid rgba(255,255,255,0.2)", cursor: "pointer", fontSize: 12, fontWeight: 800, background: "rgba(30,41,59,0.9)", color: "#fde047" }}
              >
                📯 喇叭 <kbd>{formatKeyLabel(keyBindings.horn)}</kbd>
              </button>
            </div>
          )}
          <DrivingHudBar
            speedKmh={hud.speedKmh}
            autopilot={hud.autopilot}
            autopilotKey={formatKeyLabel(keyBindings.autopilot)}
            driveBoost={driveBoost}
            vehicleName={hud.vehicleName}
            cockpitControlsOpen={cockpitControlsOpen}
            onToggleAutopilot={() => {
              const v = gameRef.current?.vehicle;
              if (!v) return;
              const on = v.toggleAutopilot();
              setHud((h) => ({ ...h, autopilot: on, toast: on ? "🤖 L4 自动驾驶已激活" : "🛞 已恢复手动驾驶" }));
            }}
            onToggleBoost={() => changeDriveBoost(!driveBoostRef.current)}
            onToggleCockpitControls={() => setCockpitControlsOpen((v) => !v)}
          />
          {showTouchStick && (
            <div style={{ display: "flex", gap: 10, alignItems: "flex-end" }}>
              <button
                type="button"
                onPointerDown={() => gameRef.current?.vehicle?.setPedalInput?.(false, true)}
                onPointerUp={() => gameRef.current?.vehicle?.setPedalInput?.(false, false)}
                onPointerLeave={() => gameRef.current?.vehicle?.setPedalInput?.(false, false)}
                onPointerCancel={() => gameRef.current?.vehicle?.setPedalInput?.(false, false)}
                style={{
                  width: 64, height: 60, borderRadius: 16, border: "2px solid rgba(248,113,113,0.7)",
                  background: "linear-gradient(180deg, rgba(185,28,28,0.9), rgba(127,29,29,0.94))",
                  color: "#fff", fontSize: 13, fontWeight: 900, cursor: "pointer", touchAction: "none",
                  boxShadow: "0 6px 18px rgba(0,0,0,0.42)",
                }}
              >
                🛑<br />刹车
              </button>
              <button
                type="button"
                onPointerDown={() => gameRef.current?.vehicle?.setPedalInput?.(true, false)}
                onPointerUp={() => gameRef.current?.vehicle?.setPedalInput?.(false, false)}
                onPointerLeave={() => gameRef.current?.vehicle?.setPedalInput?.(false, false)}
                onPointerCancel={() => gameRef.current?.vehicle?.setPedalInput?.(false, false)}
                style={{
                  width: 70, height: 76, borderRadius: 18, border: "2px solid rgba(52,211,153,0.8)",
                  background: "linear-gradient(180deg, rgba(16,185,129,0.92), rgba(6,95,70,0.95))",
                  color: "#fff", fontSize: 14, fontWeight: 900, cursor: "pointer", touchAction: "none",
                  boxShadow: "0 6px 20px rgba(0,0,0,0.46)",
                }}
              >
                ⛽<br />油门
              </button>
            </div>
          )}
        </div>
      )}

      {/* Collapsible Tactical Weapon & Street Action Pad (Peaceful Stroll vs Combat Mode) */}
      {!hud.driving && !hud.inside && !mapView && (
        <div
          aria-label="武器与街头动作面板"
          style={{
            position: "absolute",
            right: 14,
            bottom: "max(16px, env(safe-area-inset-bottom))",
            zIndex: 35,
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-end",
            gap: 8,
          }}
        >
          {emoteMenuOpen && (
            <div
              role="menu"
              aria-label="动作列表"
              style={{
                width: 288,
                padding: 10,
                borderRadius: 16,
                border: "1px solid rgba(255,255,255,0.18)",
                background: "linear-gradient(180deg, rgba(15,23,42,0.92), rgba(9,13,24,0.95))",
                boxShadow: "0 14px 36px rgba(0,0,0,0.52), inset 0 1px 0 rgba(255,255,255,0.12)",
                backdropFilter: "blur(14px)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, padding: "0 2px" }}>
                <span style={{ fontSize: 11.5, fontWeight: 800, color: "#93c5fd", letterSpacing: 0.3 }}>👋 动作列表（点选即做）</span>
                <button
                  type="button"
                  onClick={() => setEmoteMenuOpen(false)}
                  style={{ border: "none", background: "transparent", color: "#94a3b8", fontSize: 12, cursor: "pointer", padding: "0 4px" }}
                >
                  ✕
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  const act = gameRef.current?.playerActor;
                  act?.stopGesture?.();
                  act?.setSelfiePose?.(false);
                  act?.setState("idle");
                  setEmoteMenuOpen(false);
                  setHud((h) => ({ ...h, toast: "🧍 已停止当前动作，恢复自然站立" }));
                }}
                style={{
                  width: "100%",
                  marginBottom: 7,
                  padding: "7px 10px",
                  borderRadius: 10,
                  border: "1px solid rgba(56,189,248,0.45)",
                  background: "rgba(14,116,144,0.28)",
                  color: "#bae6fd",
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: "pointer",
                  textAlign: "center",
                }}
              >
                🧍 无动作 / 停止当前动作（自然站立）
              </button>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 6 }}>
                {([
                  ["jump", "⬆️", "跳跃", "Space"],
                  ["roll", "🤸", "战术翻滚", "C"],
                  ["sit", "🪑", "坐下歇息", ""],
                  ["lie", "🛏️", "躺下", ""],
                  ["wave", "👋", "挥手打招呼", "G"],
                  ["cheer", "🙌", "举手欢呼", "H"],
                  ["clap", "👏", "鼓掌喝彩", ""],
                  ["greet", "🤝", "拱手问好", ""],
                  ["text", "📱", "低头看手机", ""],
                  ["photo", "📸", "举机拍照", ""],
                  ["look", "👀", "左右环顾", ""],
                ] as const).map(([id, icon, label, hotkey]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      if (id === "jump") {
                        window.dispatchEvent(new KeyboardEvent("keydown", { key: " " }));
                        window.setTimeout(() => window.dispatchEvent(new KeyboardEvent("keyup", { key: " " })), 60);
                      } else if (id === "roll") {
                        triggerDodgeRollRef.current();
                      } else if (id === "photo") {
                        const act = gameRef.current?.playerActor;
                        act?.setSelfiePose?.(true);
                        window.setTimeout(() => act?.setSelfiePose?.(false), 3200);
                        setHud((h) => ({ ...h, toast: "📸 举起手机拍照打卡中！" }));
                      } else if (id === "lie") {
                        if (avSnap.mode === "camping") {
                          const res = gameRef.current?.toggleCampBed?.();
                          if (res) {
                            setCampBedLying(res.lying);
                            setHud((h) => ({ ...h, toast: res.toast }));
                          }
                        } else {
                          gameRef.current?.playerActor?.playGesture?.("lie");
                          const isNowLying = Boolean(gameRef.current?.playerActor?.isLyingDown?.());
                          setHud((h) => ({ ...h, toast: isNowLying ? "🛏️ 已就地平躺歇息（移动方向键或再点躺下即可起身）" : "🚶 已起身站立" }));
                        }
                      } else if (id === "sit") {
                        const benchRes = gameRef.current?.sitOnNearestBench?.() ?? "none";
                        if (benchRes === "seated") {
                          setHud((h) => ({ ...h, toast: "🪑 已坐在长椅上歇息（移动方向键或再点坐下即可起身）" }));
                        } else if (benchRes === "stood") {
                          setHud((h) => ({ ...h, toast: "🚶 已从长椅起身" }));
                        } else {
                          gameRef.current?.playerActor?.playGesture?.("sit");
                        }
                      } else {
                        gameRef.current?.playerActor?.playGesture?.(id);
                      }
                      setEmoteMenuOpen(false);
                    }}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 6,
                      padding: "7px 9px",
                      borderRadius: 10,
                      border: "1px solid rgba(148,163,184,0.2)",
                      background: "rgba(30,41,59,0.78)",
                      color: "#f8fafc",
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                    }}
                  >
                    <span>{icon} {label}</span>
                    {hotkey && !mobileUi && (
                      <kbd style={{ fontSize: 9.5, padding: "1px 4px", borderRadius: 4, background: "rgba(255,255,255,0.1)", color: "#94a3b8", fontFamily: "inherit" }}>
                        {hotkey}
                      </kbd>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
          {quickWeaponListOpen && (
            <div
              role="menu"
              aria-label="武器与器械列表"
              style={{
                width: 312,
                maxHeight: "52vh",
                overflowY: "auto",
                padding: 10,
                borderRadius: 16,
                border: "1px solid rgba(251,146,60,0.34)",
                background: "linear-gradient(180deg, rgba(15,23,42,0.93), rgba(9,13,24,0.96))",
                boxShadow: "0 14px 36px rgba(0,0,0,0.54), inset 0 1px 0 rgba(255,255,255,0.12)",
                backdropFilter: "blur(14px)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, padding: "0 2px" }}>
                <span style={{ fontSize: 11.5, fontWeight: 800, color: "#fdba74", letterSpacing: 0.3 }}>⚔️ 器械与武器列表（直接点选）</span>
                <button
                  type="button"
                  onClick={() => setQuickWeaponListOpen(false)}
                  style={{ border: "none", background: "transparent", color: "#94a3b8", fontSize: 12, cursor: "pointer", padding: "0 4px" }}
                >
                  ✕
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  gameRef.current?.urbanLife?.setEquippedWeapon("wing_chun", gameRef.current?.playerActor?.group);
                  gameRef.current?.playerActor?.setWeaponPosture?.("none");
                  setEquippedWeaponId("wing_chun");
                  setUnarmedPeaceful(true);
                  setCombatPadOpen(false);
                  setQuickWeaponListOpen(false);
                  setHud((h) => ({ ...h, toast: "🕊️ 已收起全部器械，恢复空手和平逛街模式" }));
                }}
                style={{
                  width: "100%",
                  marginBottom: 8,
                  padding: "7px 10px",
                  borderRadius: 10,
                  border: `1px solid ${unarmedPeaceful ? "rgba(52,211,153,0.9)" : "rgba(148,163,184,0.28)"}`,
                  background: unarmedPeaceful
                    ? "linear-gradient(180deg, rgba(6,95,70,0.75), rgba(6,78,59,0.88))"
                    : "rgba(30,41,59,0.72)",
                  color: unarmedPeaceful ? "#d1fae5" : "#e2e8f0",
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: "pointer",
                  textAlign: "center",
                }}
              >
                🕊️ 不装备器械 / 空手和平逛街 {unarmedPeaceful ? "✓" : ""}
              </button>
              {([
                ["melee", "🥋 武术与冷兵器器械"],
                ["firearm", "🔫 战术枪械与重武器"],
              ] as const).map(([cat, title]) => {
                const items = GBA_WEAPONS.filter((w) => (cat === "firearm" ? w.category === "firearm" : w.category !== "firearm"));
                if (!items.length) return null;
                return (
                  <div key={cat} style={{ marginBottom: cat === "melee" ? 9 : 0 }}>
                    <div style={{ fontSize: 10.5, fontWeight: 700, color: "#94a3b8", marginBottom: 5, paddingLeft: 2 }}>{title}</div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 6 }}>
                      {items.map((w) => {
                        const active = !unarmedPeaceful && w.id === equippedWeaponId;
                        const idx = GBA_WEAPONS.findIndex((x) => x.id === w.id);
                        const keyLabel = idx < 9 ? String(idx + 1) : idx === 9 ? "0" : idx === 10 ? "-" : "=";
                        return (
                          <button
                            key={w.id}
                            type="button"
                            onClick={() => {
                              gameRef.current?.urbanLife?.setEquippedWeapon(w.id, gameRef.current?.playerActor?.group);
                              setEquippedWeaponId(w.id);
                              setUnarmedPeaceful(false);
                              const a = gameRef.current?.urbanLife?.getAmmoState();
                              if (a) setAmmoUi({ ammo: a.ammo, maxAmmo: a.maxAmmo, reloading: a.reloading });
                              setCombatPadOpen(true);
                              setQuickWeaponListOpen(false);
                              setHud((h) => ({ ...h, toast: `${w.emoji} 已装备【${w.name}】` }));
                            }}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 4,
                              padding: "7px 8px",
                              borderRadius: 10,
                              border: `1px solid ${active ? "rgba(251,146,60,0.9)" : "rgba(148,163,184,0.2)"}`,
                              background: active
                                ? "linear-gradient(180deg, rgba(194,65,12,0.72), rgba(124,45,18,0.85))"
                                : "rgba(30,41,59,0.78)",
                              color: active ? "#fff7ed" : "#f8fafc",
                              fontSize: 11.5,
                              fontWeight: active ? 800 : 700,
                              cursor: "pointer",
                              textAlign: "left",
                              overflow: "hidden",
                            }}
                          >
                            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{w.emoji} {w.name}</span>
                            {!mobileUi && (
                              <kbd style={{ fontSize: 9.5, padding: "1px 4px", borderRadius: 4, background: "rgba(255,255,255,0.12)", color: active ? "#fed7aa" : "#94a3b8", fontFamily: "inherit", flexShrink: 0 }}>
                                {keyLabel}
                              </kbd>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {!(combatPadOpen || equippedWeapon.category === "firearm") ? (
            <div
              style={{
                display: "flex",
                gap: 6,
                alignItems: "center",
                padding: "5px 7px",
                borderRadius: 18,
                background: "linear-gradient(180deg, rgba(15,23,42,0.82), rgba(9,13,24,0.88))",
                border: "1px solid rgba(255,255,255,0.16)",
                boxShadow: "0 10px 28px rgba(0,0,0,0.38), inset 0 1px 0 rgba(255,255,255,0.12)",
                backdropFilter: "blur(12px)",
              }}
            >
              <button
                type="button"
                title="跳跃 (Space，支持起跳缓冲与落地屈膝缓冲)"
                onClick={() => {
                  window.dispatchEvent(new KeyboardEvent("keydown", { key: " " }));
                  window.setTimeout(() => window.dispatchEvent(new KeyboardEvent("keyup", { key: " " })), 60);
                }}
                style={{
                  display: "inline-flex", alignItems: "center", gap: 5,
                  padding: "7px 11px", borderRadius: 12,
                  border: "1px solid rgba(148,163,184,0.24)",
                  background: "linear-gradient(180deg, rgba(30,41,59,0.78), rgba(15,23,42,0.88))",
                  color: "#f1f5f9", fontSize: 12, fontWeight: 800, cursor: "pointer",
                  boxShadow: "inset 0 1px 0 rgba(255,255,255,0.08)",
                }}
              >
                <span>⬆️</span>
                <span>跳跃</span>
                {!mobileUi && <kbd style={{ fontSize: 9.5, padding: "1px 4px", borderRadius: 4, background: "rgba(255,255,255,0.1)", color: "#94a3b8", fontFamily: "inherit" }}>Space</kbd>}
              </button>
              <button
                type="button"
                title="360° 战术翻滚闪避 (快捷键 C · 短暂无敌帧)"
                onClick={() => triggerDodgeRollRef.current()}
                style={{
                  display: "inline-flex", alignItems: "center", gap: 5,
                  padding: "7px 11px", borderRadius: 12,
                  border: "1px solid rgba(52,211,153,0.42)",
                  background: "linear-gradient(180deg, rgba(6,78,59,0.58), rgba(6,55,44,0.78))",
                  color: "#a7f3d0", fontSize: 12, fontWeight: 800, cursor: "pointer",
                  boxShadow: "inset 0 1px 0 rgba(167,243,208,0.16)",
                }}
              >
                <span>🤸</span>
                <span>翻滚</span>
                {!mobileUi && <kbd style={{ fontSize: 9.5, padding: "1px 4px", borderRadius: 4, background: "rgba(52,211,153,0.16)", color: "#6ee7b7", fontFamily: "inherit" }}>C</kbd>}
              </button>
              <button
                type="button"
                title="展开动作列表（点选即做）"
                aria-expanded={emoteMenuOpen}
                onClick={() => { setQuickWeaponListOpen(false); setEmoteMenuOpen((v) => !v); }}
                style={{
                  display: "inline-flex", alignItems: "center", gap: 5,
                  padding: "7px 11px", borderRadius: 12,
                  border: `1px solid ${emoteMenuOpen ? "rgba(56,189,248,0.8)" : "rgba(148,163,184,0.24)"}`,
                  background: emoteMenuOpen
                    ? "linear-gradient(180deg, rgba(2,132,199,0.88), rgba(3,105,161,0.92))"
                    : "linear-gradient(180deg, rgba(30,41,59,0.78), rgba(15,23,42,0.88))",
                  color: "#f8fafc", fontSize: 12, fontWeight: 800, cursor: "pointer",
                  boxShadow: "inset 0 1px 0 rgba(255,255,255,0.1)",
                }}
              >
                <span>👋</span>
                <span>动作</span>
                <span style={{ fontSize: 10, opacity: 0.78 }}>{emoteMenuOpen ? "▴" : "▾"}</span>
              </button>
              <button
                type="button"
                title="展开器械与武器列表（直接点选，无需逐个轮换）"
                aria-expanded={quickWeaponListOpen}
                onClick={() => { setEmoteMenuOpen(false); setQuickWeaponListOpen((v) => !v); }}
                style={{
                  display: "inline-flex", alignItems: "center", gap: 5,
                  padding: "7px 11px", borderRadius: 12,
                  border: `1px solid ${quickWeaponListOpen ? "rgba(251,146,60,0.9)" : "rgba(251,146,60,0.42)"}`,
                  background: quickWeaponListOpen
                    ? "linear-gradient(180deg, rgba(194,65,12,0.86), rgba(124,45,18,0.92))"
                    : "linear-gradient(180deg, rgba(124,45,18,0.52), rgba(67,20,7,0.72))",
                  color: "#fed7aa", fontSize: 12, fontWeight: 800, cursor: "pointer",
                  boxShadow: "inset 0 1px 0 rgba(253,186,116,0.15)",
                }}
              >
                <span>⚔️</span>
                <span>器械</span>
                <span style={{ fontSize: 10, opacity: 0.78 }}>{quickWeaponListOpen ? "▴" : "▾"}</span>
              </button>
            </div>
          ) : (
            <>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  title="收起战斗按键（和平逛街模式）"
                  onClick={() => {
                    setCombatPadOpen(false);
                    setQuickWeaponListOpen(false);
                    setUnarmedPeaceful(true);
                    if (equippedWeapon.category === "firearm") {
                      gameRef.current?.urbanLife?.setEquippedWeapon("wing_chun", gameRef.current?.playerActor?.group);
                      setEquippedWeaponId("wing_chun");
                    }
                    gameRef.current?.playerActor?.setWeaponPosture?.("none");
                  }}
                  style={{
                    padding: "7px 10px", borderRadius: 999, border: "1px solid rgba(255,255,255,0.18)",
                    background: "rgba(15,23,42,0.8)", color: "#cbd5e1", fontSize: 12, fontWeight: 800, cursor: "pointer", }}
                >
                  ✕ 收起
                </button>
                <button
                  type="button"
                  title="打开器械与武器列表（直接选择，无需轮换）"
                  aria-expanded={quickWeaponListOpen}
                  onClick={() => { setEmoteMenuOpen(false); setQuickWeaponListOpen((v) => !v); }}
                  style={{
                    padding: "7px 11px", borderRadius: 999,
                    border: `1px solid ${quickWeaponListOpen ? "rgba(251,146,60,0.9)" : "rgba(251,146,60,0.45)"}`,
                    background: quickWeaponListOpen ? "rgba(154,52,18,0.92)" : "rgba(15,23,42,0.86)",
                    color: "#fed7aa", fontSize: 12, fontWeight: 800, cursor: "pointer", }}
                >
                  {equippedWeapon.emoji} {equippedWeapon.name} {quickWeaponListOpen ? "▴" : "▾"}
                </button>
            {ammoUi.maxAmmo > 0 && (
              <button
                type="button"
                title="更换弹匣 (快捷键 R)"
                onClick={() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "r" }))}
                style={{
                  padding: "7px 11px", borderRadius: 12, border: "1px solid rgba(96,165,250,0.55)",
                  background: "rgba(15,23,42,0.86)", color: "#93c5fd", fontSize: 12, fontWeight: 800, cursor: "pointer", }}
              >
                🔄 {ammoUi.reloading ? "换弹…" : `${ammoUi.ammo}/${ammoUi.maxAmmo}`}
              </button>
            )}
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <button
              type="button"
              title="战术闪避（短暂无敌躲子弹/刀劈 · 快捷键 C）"
              onClick={() => triggerDodgeRollRef.current()}
              style={{
                width: 48, height: 48, borderRadius: "50%", border: "1px solid rgba(255,255,255,0.22)",
                background: "rgba(10,16,26,0.78)", color: "#e2e8f0", fontSize: 11, fontWeight: 800, cursor: "pointer", boxShadow: "0 4px 14px rgba(0,0,0,0.32)",
              }}
            >
              🤸<br />闪避
            </button>
            <button
              type="button"
              title={equippedWeapon.category === "firearm" ? "开镜瞄准（过肩拉近 + 提高爆头率）" : "刀锋/咏春格挡反击"}
              aria-pressed={aiming}
              onClick={() => setAiming((a) => !a)}
              style={{
                width: 50, height: 50, borderRadius: "50%", border: `1px solid ${aiming ? "rgba(255,255,255,0.65)" : "rgba(255,255,255,0.22)"}`,
                background: aiming ? "rgba(30,41,59,0.92)" : "rgba(10,16,26,0.78)",
                color: "#f8fafc", fontSize: 11, fontWeight: 800, cursor: "pointer", boxShadow: "0 4px 14px rgba(0,0,0,0.32)",
              }}
            >
              {equippedWeapon.category === "firearm" ? "🎯" : "🛡️"}<br />{equippedWeapon.category === "firearm" ? "瞄准" : "格挡"}
            </button>
            {equippedWeapon.category !== "firearm" && (
              <button
                type="button"
                title="寸劲破防重击 (1.75× 伤害)"
                onClick={() => triggerHeavyAttackRef.current()}
                style={{
                  width: 52, height: 52, borderRadius: "50%", border: "1px solid rgba(255,255,255,0.28)",
                  background: "rgba(18,26,38,0.84)",
                  color: "#f8fafc", fontSize: 11, fontWeight: 800, cursor: "pointer", boxShadow: "0 4px 14px rgba(0,0,0,0.35)",
                }}
              >
                ⚡<br />重击
              </button>
            )}
            <button
              type="button"
              title={`按住连发/攻击：${equippedWeapon.name} (快捷键 J / 左键)`}
              onPointerDown={() => {
                triggerPlayerAttackRef.current();
                if (autoFireTimerRef.current) window.clearInterval(autoFireTimerRef.current);
                autoFireTimerRef.current = window.setInterval(() => triggerPlayerAttackRef.current(), 95);
              }}
              onPointerUp={() => { if (autoFireTimerRef.current) { window.clearInterval(autoFireTimerRef.current); autoFireTimerRef.current = null; } }}
              onPointerLeave={() => { if (autoFireTimerRef.current) { window.clearInterval(autoFireTimerRef.current); autoFireTimerRef.current = null; } }}
              onPointerCancel={() => { if (autoFireTimerRef.current) { window.clearInterval(autoFireTimerRef.current); autoFireTimerRef.current = null; } }}
              style={{
                width: 64, height: 64, borderRadius: "50%", border: "1.5px solid rgba(248,113,113,0.65)",
                background: "rgba(24, 18, 24, 0.86)",
                color: "#fff", fontSize: 13, fontWeight: 900, cursor: "pointer", touchAction: "none", boxShadow: "0 6px 20px rgba(0,0,0,0.45)",
              }}
            >
              {equippedWeapon.emoji}<br />{equippedWeapon.category === "firearm" ? "开火" : "连招"}
            </button>
          </div>
            </>
          )}
        </div>
      )}

      {navOpen && <World2Popup title="🧭 出行导航" onClose={() => setNavOpen(false)} mobileUi={mobileUi} width={520}>
        <div style={{ color: "var(--dim)", fontSize: 12, marginBottom: 9 }}>当前：{GBA_REGION_NAMES[regionId]} · 选步行方式立即生效；选车辆会把载具放到附近道路，按 F / E 上车</div>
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
            <button type="button" onClick={() => onChooseRide((name) => name.startsWith("RoboTaxi"), "RoboTaxi 无人出租")} style={navModeButtonStyle(false)}>🤖 RoboTaxi 自动驾驶</button>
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

      {passengerStatus && <div className="world2-current-street" role="status" style={{ position: "fixed", top: 62, left: "50%", transform: "translateX(-50%)", zIndex: 88, pointerEvents: "auto", display: "flex", gap: 10, alignItems: "center", padding: "7px 14px", borderRadius: 999, background: "rgba(12,18,30,0.88)", border: "1px solid rgba(56,189,248,0.45)", color: "#f8fafc", backdropFilter: "blur(8px)" }}>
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
          <label style={{ display: "grid", gridColumn: "1 / -1", gridTemplateColumns: "1fr auto", gap: "5px 10px", alignItems: "center", padding: "9px 10px", marginBottom: 8, borderRadius: 12, background: "var(--surface2)", color: "var(--text)", fontSize: 13, fontWeight: 750 }}>
            <span>雨后柏油路积水镜面反射 (GTA 6 Wet Reflection) <small style={{ display: "block", color: "var(--dim)", fontWeight: 500 }}>控制街道水洼对霓虹灯、晚霞与高楼的清漆镜面反射强度</small></span>
            <output style={{ fontVariantNumeric: "tabular-nums" }}>{Math.round((gameRef.current?.scene?.getRoadWetness?.() ?? 0.28) * 100)}%</output>
            <input aria-label="雨后柏油路积水镜面反射" type="range" min="0" max="1.4" step="0.05" defaultValue={gameRef.current?.scene?.getRoadWetness?.() ?? 0.28}
              onInput={(event) => {
                const w = Number(event.currentTarget.value);
                gameRef.current?.scene?.setRoadWetness?.(w);
                const output = event.currentTarget.parentElement?.querySelector("output");
                if (output) output.value = `${Math.round(w * 100)}%`;
              }}
              style={{ gridColumn: "1 / -1", width: "100%", accentColor: "#00b8d4" }} />
          </label>
          <div style={{ gridColumn: "1 / -1", padding: "10px 11px", marginBottom: 8, borderRadius: 12, background: "var(--surface2)", color: "var(--text)", border: "1px solid var(--line)" }}>
            <b style={{ display: "block", fontSize: 13, marginBottom: 4 }}>🚀 多人同屏 GPU 合批压测 (3 档 LOD + GPU 顶点动画)</b>
            <small style={{ display: "block", color: "var(--dim)", marginBottom: 7 }}>
              当前在线 {crowdStats.totalPeers} 人 · 近景骨骼 {crowdStats.nearRiggedCount}/{crowdStats.adaptiveNearCap} · GPU合批 {crowdStats.gpuInstancedCount} 人 · 合批车 {crowdStats.gpuVehicleCount} 辆
            </small>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
              {([
                [0, false, "关闭"],
                [50, false, "50 人混行"],
                [200, false, "200 人混行"],
                [50, true, "🚗 50 辆全飙车"],
                [120, true, "🚗 120 辆全飙车"],
                [200, true, "🚗 200 辆全飙车"],
              ] as const).map(([cnt, allCars, label]) => {
                const active = crowdSimCount === cnt && crowdSimAllCars === allCars;
                return (
                  <button
                    key={`${cnt}-${allCars}`}
                    type="button"
                    aria-pressed={active}
                    onClick={() => crowdSimToggleRef.current(cnt, allCars)}
                    style={{
                      ...btnStyle,
                      padding: "6px 6px",
                      fontSize: 11.5,
                      textAlign: "center",
                      background: active ? "#0ea5e9" : "var(--surface)",
                      color: active ? "white" : "var(--text)",
                      borderColor: active ? "#0284c7" : "var(--line)",
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
          <div style={{ gridColumn: "1 / -1", padding: "10px 11px", marginBottom: 8, borderRadius: 12, background: "var(--surface2)", color: "var(--text)", border: "1px solid var(--line)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <b style={{ fontSize: 13 }}>🧍 主人公 3D 高精模型与造型 (8 款高清 PBR)</b>
              <button
                type="button"
                onClick={() => { setControlsOpen(false); setCharacterStudioOpen(true); }}
                style={{ ...btnStyle, padding: "4px 9px", fontSize: 11, background: "#0ea5e9", color: "#fff", borderColor: "#0284c7" }}
              >
                🎨 捏脸换装工坊
              </button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 6 }}>
              {([
                ["npc_boss", "central_exec", "🤵 中环金融精英 (高清男主)"],
                ["npc_boss", "bay_pilot", "🚁 湾区低空飞行员"],
                ["remy", "tech_geek", "🧑‍💻 湾区清爽男主"],
                ["athletic_man", "bay_athlete", "🏃‍♀️ 深圳湾运动女神"],
                ["athletic_man", "qianhai_director", "👩‍💼 前海职场女总监"],
                ["npc_boss", "hk_retro", "🎞️ 港风复古男神"],
                ["athletic_man", "oct_curator", "🎨 华侨城艺术策展人"],
                ["remy", "livehouse_singer", "🎸 滨海乐队主唱"],
              ] as const).map(([vId, presetId, label]) => {
                const preset = GBA_COSTUME_PRESETS.find((p) => p.id === presetId);
                const active = heroVariant === vId && (!preset?.patch.shirtColor || heroCustom.shirtColor === preset.patch.shirtColor);
                return (
                  <button
                    key={presetId}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setHeroVariant(vId);
                      if (preset && vId !== "remy") {
                        const nextCfg: CharacterCustomization = { ...heroCustom, ...preset.patch, variant: vId };
                        setHeroCustom(nextCfg);
                        saveCharacterCustomization(nextCfg);
                        void gameRef.current?.applyHeroCustomization?.(nextCfg);
                      } else {
                        void gameRef.current?.switchHeroVariant?.(vId);
                      }
                      setHud((h) => ({ ...h, toast: `🧍 已切换主人公 3D 模型与造型：${label}` }));
                    }}
                    style={{
                      ...btnStyle,
                      padding: "7px 8px",
                      fontSize: 12,
                      textAlign: "center",
                      background: active ? "#e94228" : "var(--surface)",
                      color: active ? "white" : "var(--text)",
                      borderColor: active ? "#e94228" : "var(--line)",
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
          <div style={{ gridColumn: "1 / -1", padding: "10px 11px", marginBottom: 8, borderRadius: 12, background: consoleUltra ? "linear-gradient(135deg, #0b1d2e, #1b3b5a)" : "var(--surface2)", color: consoleUltra ? "#e8f7ff" : "var(--text)", border: consoleUltra ? "1.5px solid #00f0ff" : "1px solid var(--line)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <div>
                <b style={{ fontSize: 13 }}>🖥️ 主机/PC 次世代 HDR 辉光与原生 2K/4K 超采样</b>
                <small style={{ display: "block", opacity: 0.78, fontSize: 11, marginTop: 2 }}>
                  启用 UnrealBloomPass 电影级霓虹辉光后处理管线 + 锁定原生 Retina 2.0x 超采样分辨率
                </small>
              </div>
              <button
                type="button"
                aria-pressed={consoleUltra}
                onClick={() => {
                  const next = !consoleUltra;
                  setConsoleUltra(next);
                  gameRef.current?.scene?.setConsoleUltraMode?.(next);
                  setHud((h) => ({
                    ...h,
                    toast: next
                      ? "🖥️ 已开启 主机/PC 次世代 HDR 光追级后处理 (UnrealBloom + 原生 2.0x Retina 超采样)"
                      : "已切回 浏览器自适应帧率模式",
                  }));
                }}
                style={{ ...btnStyle, padding: "6px 12px", background: consoleUltra ? "#00e5ff" : "#18222f", color: consoleUltra ? "#061523" : "white", borderColor: "transparent", fontWeight: 900 }}
              >
                {consoleUltra ? "✨ 主机 HDR 已开启" : "开启主机级 HDR"}
              </button>
            </div>
            {consoleUltra && (
              <label style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: "4px 8px", alignItems: "center", marginTop: 8, fontSize: 12, fontWeight: 700 }}>
                <span>HDR 霓虹与晚霞高光溢散强度 (Unreal Bloom)</span>
                <output>{Math.round(bloomStrengthUi * 100)}%</output>
                <input
                  aria-label="HDR 辉光强度"
                  type="range"
                  min="0"
                  max="1.5"
                  step="0.05"
                  value={bloomStrengthUi}
                  onChange={(event) => {
                    const val = Number(event.currentTarget.value);
                    setBloomStrengthUi(val);
                    gameRef.current?.scene?.setBloomStrength?.(val);
                  }}
                  style={{ gridColumn: "1 / -1", width: "100%", accentColor: "#00f0ff" }}
                />
              </label>
            )}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 7, marginBottom: 8 }}>
            <button type="button" className="menu-item" onClick={() => {
              timePresetRef.current(17.95);
              gameRef.current?.scene?.setRoadWetness?.(1.15);
              setConsoleUltra(true);
              gameRef.current?.scene?.setConsoleUltraMode?.(true);
              applyDioramaPatch({ seaFogDensity: 0.72 });
              setCinematicView(true);
              setHud((h) => ({ ...h, toast: "🌅 已切换 GTA 6 罪恶都市晚霞湿滑镜面光追预设 · 主机 HDR Bloom + 落日体积云 + 积水倒影全开" }));
            }} style={{ background: "linear-gradient(135deg, #2d122b, #c84b31)", color: "#ffe3b8", border: "1px solid #ff9e6d", fontWeight: 900 }}>🌅 罪恶都市晚霞镜面预设</button>
            <button type="button" className="menu-item" onClick={() => {
              timePresetRef.current(21.5);
              gameRef.current?.scene?.setRoadWetness?.(1.35);
              setConsoleUltra(true);
              gameRef.current?.scene?.setConsoleUltraMode?.(true);
              applyDioramaPatch((prev) => ({ ...prev, seaFogDensity: 0.55, kit: { ...prev.kit, neonIntensity: 2.15 } }));
              setCinematicView(true);
              setHud((h) => ({ ...h, toast: "🌃 已切换 赛博湾区雨夜霓虹反射预设 · 主机 HDR Bloom + 215% 霓虹辉光 + 135% 路面镜面反射" }));
            }} style={{ background: "linear-gradient(135deg, #09192b, #006978)", color: "#88f7ff", border: "1px solid #00f0ff", fontWeight: 900 }}>🌃 赛博雨夜霓虹镜面预设</button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 7 }}>
            <button type="button" className="menu-item" aria-pressed={atlasOpen || mapView} onClick={() => { setControlsOpen(false); openAtlas(); }} style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--line)" }}>{mapView ? "↩ 街道" : "🗺 整片地图"}</button>
            <button type="button" className="menu-item" onClick={() => timePresetRef.current(12)} style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--line)" }}>☀️ 白天</button>
            <button type="button" className="menu-item" onClick={() => timePresetRef.current(18.5)} style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--line)" }}>🌇 黄昏</button>
            <button type="button" className="menu-item" onClick={() => timePresetRef.current(21)} style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--line)" }}>🌙 夜晚</button>
            <button type="button" className="menu-item" onClick={() => realTimeRef.current()} style={{ background: liveSyncEnabled ? "#eff6ff" : "var(--surface)", color: "var(--text)", border: liveSyncEnabled ? "1px solid #93c5fd" : "1px solid var(--line)" }}>{liveSyncEnabled ? "🕐 实况时间+天气·已开" : "🕐 同步北京时间+天气"}</button>
            <button type="button" className="menu-item" aria-pressed={timeLapseView} onClick={() => timeLapseRef.current()} style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--line)" }}>{timeLapseView ? "⏸ 停止延时摄影" : "🎥 延时摄影"}</button>
            <button type="button" className="menu-item" aria-pressed={rainView} onClick={() => weatherToggleRef.current()} style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--line)" }}>{rainView ? "🌧 雨天" : "🌤 晴天"}</button>
            <button type="button" className="menu-item" aria-pressed={undergroundVisible} onClick={() => undergroundToggleRef.current()} style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--line)" }}>{undergroundVisible ? "🚇 隐藏地下" : "🚇 地下透视"}</button>
            <button type="button" className="menu-item" onClick={() => { const next = !audioEnabled; setAudioEnabled(next); setSound(next); }} style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--line)" }}>{audioEnabled ? "🔊 声音开" : "🔇 声音关"}</button>
            <button type="button" className="menu-item" onClick={() => { setControlsOpen(false); setCityTransitOpen(true); }} style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--line)" }}>🚄 湾区城际</button>
            <button type="button" className="menu-item" aria-pressed={cinematicView} onClick={() => setCinematicView((enabled) => !enabled)} style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--line)" }}>{cinematicView ? "🎬 关闭电影画幅" : "🎬 电影级画幅"}</button>
            <button type="button" className="menu-item" onClick={() => perfToggleRef.current()} style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--line)" }}>📊 帧率与性能 (F3)</button>
            <button type="button" className="menu-item" onClick={() => setLabelDensity((density) => {
              const next = density === "few" ? "normal" : density === "normal" ? "all" : "few";
              placeDensityRef.current(next);
              return next;
            })} style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--line)" }}>🏷️ 标签密度：{labelDensity === "few" ? "精简" : labelDensity === "normal" ? "标准" : "全部"}</button>
            <button type="button" className="menu-item" onClick={() => { returnToPlayerRef.current(); setControlsOpen(false); }} style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--line)" }}>🎯 镜头回到角色</button>
            <button type="button" className="menu-item" onClick={() => { setControlsOpen(false); setKeybindsOpen(true); }} style={{ gridColumn: "1 / -1", background: "#1b2838", color: "#fff", border: "1px solid #4cc9f0", fontWeight: 900 }}>⌨️ 键位指南与自定义改键 (?)</button>
            <button type="button" className="menu-item" onClick={() => { setControlsOpen(false); setDioramaModalOpen(true); }} style={{ gridColumn: "1 / -1", background: "#0d2233", color: "#88f7ff", border: "1px solid #00f0ff", fontWeight: 900 }}>🏝️ 3D 微缩动态沙盘 · 参数化高精建筑工坊</button>
          </div>
      </World2Popup>}

      {keybindsOpen && <World2Popup title="⌨️ 键位指南与自定义改键 (GTA / 热血无赖)" onClose={() => { setRebindingAction(null); setKeybindsOpen(false); }} mobileUi={mobileUi} width={520}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 10, fontSize: 12, color: "var(--dim)" }}>
          <span>点击右侧按键即可自定义改键（自动保存）；移动固定为 WASD / 方向键，冲刺/加速为 Shift，跳跃/手刹为 Space，左键攻击/开火，右键瞄准。</span>
          <button
            type="button"
            onClick={() => {
              setRebindingAction(null);
              setKeyBindings(resetKeyBindings());
            }}
            style={{ ...btnStyle, padding: "5px 10px", fontSize: 12, flexShrink: 0 }}
          >
            恢复默认
          </button>
        </div>
        {(
          [
            ["foot", "🚶 步行与视角"],
            ["vehicle", "🚗 驾驶载具"],
            ["combat", "🔫 武器与战斗"],
            ["world", "🗺️ 地图与环境"],
          ] as const
        ).map(([groupId, title]) => (
          <section key={groupId} style={{ marginBottom: 10 }}>
            <strong style={{ display: "block", fontSize: 13, marginBottom: 6 }}>{title}</strong>
            <div style={{ display: "grid", gap: 5 }}>
              {KEY_ACTION_LIST.filter((item) => item.group === groupId).map((item) => {
                const isListening = rebindingAction === item.id;
                return (
                  <div
                    key={item.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 10,
                      padding: "6px 10px",
                      borderRadius: 10,
                      background: "var(--surface2)",
                      border: isListening ? "1.5px solid #e94228" : "1px solid var(--line)",
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 750 }}>{item.label}</div>
                      {item.note && <div style={{ fontSize: 11, color: "var(--dim)" }}>{item.note}</div>}
                    </div>
                    <button
                      type="button"
                      onClick={() => setRebindingAction(isListening ? null : item.id)}
                      style={{
                        ...btnStyle,
                        minWidth: 74,
                        padding: "5px 10px",
                        fontSize: 12,
                        fontWeight: 900,
                        background: isListening ? "#e94228" : "#18222f",
                        color: "white",
                        borderColor: "transparent",
                      }}
                    >
                      {isListening ? "按任意键…" : formatKeyLabel(keyBindings[item.id])}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </World2Popup>}

      {dioramaModalOpen && <World2Popup title={`🏝️ ${GBA_REGION_NAMES[regionId]} · 3D 微缩动态沙盘 & 参数化高精资产工坊`} onClose={() => setDioramaModalOpen(false)} mobileUi={mobileUi} width={540}>
        <div style={{ display: "grid", gap: 10 }}>
          <article style={{ ...legacyCardStyle, background: "#0d1b2a", color: "#e8f4ff", borderColor: "#00f0ff" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <div>
                <b style={{ fontSize: 15, color: "#6ef7ff" }}>🏝️ Claude Fable 级 3D 实时微缩沙盘</b>
                <span style={{ display: "block", fontSize: 12, color: "#b6d4ee", marginTop: 2 }}>
                  等距移轴视角 + 实时无人驾驶车队、双层观光巴、珠江/维港全景游船与动态平流海雾
                </span>
              </div>
              <button
                type="button"
                onClick={toggleDioramaSandbox}
                style={{ ...btnStyle, background: dioramaConfig.dioramaActive ? "#e94228" : "#00b8d4", color: "white", borderColor: "transparent", fontWeight: 900 }}
              >
                {dioramaConfig.dioramaActive ? "🚶 退出沙盘回街景" : "🏝️ 开启 3D 微缩沙盘视角"}
              </button>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 7, marginTop: 10 }}>
              <button type="button" onClick={() => {
                gameRef.current?.livingDiorama?.dispatchRoboTaxiAt({ x: livePose.x, z: livePose.z });
                setHud((h) => ({ ...h, toast: "🤖 已调度湾区 RoboTaxi 无人驾驶车队向当前街区集结！" }));
              }} style={{ ...btnStyle, background: "rgba(0,240,255,0.16)", color: "#88f7ff", borderColor: "#00f0ff", fontSize: 12 }}>
                🤖 调度 RoboTaxi 无人车队集结
              </button>
              <button type="button" onClick={() => {
                applyDioramaPatch((prev) => ({ ...prev, showTelemetryTrails: !prev.showTelemetryTrails }));
              }} style={{ ...btnStyle, background: "rgba(255,255,255,0.1)", color: "white", borderColor: "rgba(255,255,255,0.28)", fontSize: 12 }}>
                {dioramaConfig.showTelemetryTrails ? "✨ 隐藏交通流光轨迹" : "✨ 显示交通流光轨迹"}
              </button>
              <button type="button" onClick={() => {
                timePresetRef.current(6.6);
                applyDioramaPatch({ seaFogDensity: 1.45 });
              }} style={{ ...btnStyle, background: "rgba(255,193,110,0.16)", color: "#ffd599", borderColor: "#ffb74d", fontSize: 12 }}>
                🌅 晨曦破晓平流海雾奇观
              </button>
            </div>
          </article>

          <article style={legacyCardStyle}>
            <b style={{ display: "block", marginBottom: 6 }}>🌫️ 动态气候与微缩移轴调控</b>
            <div style={{ display: "grid", gap: 8 }}>
              <label style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 4, fontSize: 12, fontWeight: 700 }}>
                <span>珠江口 / 维港平流海雾浓度（高层塔尖穿云效果）</span>
                <span>{Math.round(dioramaConfig.seaFogDensity * 100)}%</span>
                <input
                  aria-label="平流海雾浓度"
                  type="range"
                  min="0"
                  max="2"
                  step="0.05"
                  value={dioramaConfig.seaFogDensity}
                  onChange={(e) => applyDioramaPatch({ seaFogDensity: Number(e.target.value) })}
                  style={{ gridColumn: "1 / -1", width: "100%", accentColor: "#0097a7" }}
                />
              </label>
              <label style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 4, fontSize: 12, fontWeight: 700 }}>
                <span>无人车 / 观光巴 / 游船动态运力密度</span>
                <span>{Math.round(dioramaConfig.fleetDensity * 100)}%</span>
                <input
                  aria-label="动态运力密度"
                  type="range"
                  min="0.5"
                  max="2"
                  step="0.1"
                  value={dioramaConfig.fleetDensity}
                  onChange={(e) => applyDioramaPatch({ fleetDensity: Number(e.target.value) })}
                  style={{ gridColumn: "1 / -1", width: "100%", accentColor: "#0097a7" }}
                />
              </label>
              <label style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 4, fontSize: 12, fontWeight: 700 }}>
                <span>移轴微缩景深暗角强度 (Tilt-Shift)</span>
                <span>{Math.round(dioramaConfig.tiltShiftStrength * 100)}%</span>
                <input
                  aria-label="移轴景深强度"
                  type="range"
                  min="0"
                  max="1.5"
                  step="0.05"
                  value={dioramaConfig.tiltShiftStrength}
                  onChange={(e) => applyDioramaPatch({ tiltShiftStrength: Number(e.target.value) })}
                  style={{ gridColumn: "1 / -1", width: "100%", accentColor: "#0097a7" }}
                />
              </label>
            </div>
          </article>

          <article style={legacyCardStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <b>🏛️ 高精度 PBR 参数化建筑与景观套件 (Models-as-Code)</b>
              <span style={{ fontSize: 11, color: "#146b4e", fontWeight: 800 }}>高细分曲面 · 零低模</span>
            </div>
            <p style={{ margin: "0 0 8px", fontSize: 12, color: "#5c5347" }}>
              实时调节城市公园「岭南飞檐琉璃亭阁」、干道「智能悬挑电车站台」、无人驾驶舱与「城市中心莫比乌斯雕塑」的几何曲率与材质属性：
            </p>
            <div style={{ display: "grid", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, fontSize: 12, fontWeight: 700 }}>
                <span>岭南琉璃亭重檐层数</span>
                <div style={{ display: "flex", gap: 6 }}>
                  {[1, 2, 3].map((tiers) => (
                    <button
                      key={tiers}
                      type="button"
                      onClick={() => applyDioramaPatch((prev) => ({ ...prev, kit: { ...prev.kit, pavilionTiers: tiers } }))}
                      style={{
                        ...btnStyle,
                        padding: "4px 10px",
                        background: dioramaConfig.kit.pavilionTiers === tiers ? "#14202e" : "#f3ecdc",
                        color: dioramaConfig.kit.pavilionTiers === tiers ? "white" : "#211e1a",
                      }}
                    >
                      {tiers} 重檐
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, fontSize: 12, fontWeight: 700 }}>
                <span>皇家琉璃瓦釉色方案</span>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                  {([
                    ["imperialGold", "琉璃金"],
                    ["emerald", "翡翠绿"],
                    ["cobaltBlue", "霁蓝釉"],
                    ["cinnabar", "朱砂红"],
                  ] as const).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => applyDioramaPatch((prev) => ({ ...prev, kit: { ...prev.kit, tilePalette: id } }))}
                      style={{
                        ...btnStyle,
                        padding: "4px 9px",
                        fontSize: 12,
                        background: dioramaConfig.kit.tilePalette === id ? "#14202e" : "#f3ecdc",
                        color: dioramaConfig.kit.tilePalette === id ? "white" : "#211e1a",
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <label style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 4, fontSize: 12, fontWeight: 700 }}>
                <span>岭南飞檐翘角弧度 (Eave Curvature)</span>
                <span>{dioramaConfig.kit.eaveCurvature.toFixed(2)}×</span>
                <input
                  aria-label="岭南飞檐翘角弧度"
                  type="range"
                  min="0.5"
                  max="1.6"
                  step="0.05"
                  value={dioramaConfig.kit.eaveCurvature}
                  onChange={(e) =>
                    applyDioramaPatch((prev) => ({
                      ...prev,
                      kit: { ...prev.kit, eaveCurvature: Number(e.target.value) },
                    }))
                  }
                  style={{ gridColumn: "1 / -1", width: "100%", accentColor: "#d99b26" }}
                />
              </label>

              <label style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 4, fontSize: 12, fontWeight: 700 }}>
                <span>智能站台 / 无人车激光雷达霓虹辉光强度</span>
                <span>{Math.round(dioramaConfig.kit.neonIntensity * 100)}%</span>
                <input
                  aria-label="霓虹辉光强度"
                  type="range"
                  min="0.4"
                  max="2.5"
                  step="0.05"
                  value={dioramaConfig.kit.neonIntensity}
                  onChange={(e) =>
                    applyDioramaPatch((prev) => ({
                      ...prev,
                      kit: { ...prev.kit, neonIntensity: Number(e.target.value) },
                    }))
                  }
                  style={{ gridColumn: "1 / -1", width: "100%", accentColor: "#d99b26" }}
                />
              </label>

              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, fontSize: 12, fontWeight: 700 }}>
                <span>湾区智慧交通主题霓虹色温</span>
                <div style={{ display: "flex", gap: 6 }}>
                  {([
                    ["#00f0ff", "赛博青"],
                    ["#ffb300", "琥珀金"],
                    ["#ff2e93", "维港霓虹粉"],
                    ["#00e676", "零碳翠绿"],
                  ] as const).map(([hex, label]) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => applyDioramaPatch((prev) => ({ ...prev, kit: { ...prev.kit, neonAccentHex: hex } }))}
                      style={{
                        ...btnStyle,
                        padding: "4px 9px",
                        fontSize: 12,
                        background: dioramaConfig.kit.neonAccentHex === hex ? "#14202e" : "#f3ecdc",
                        color: dioramaConfig.kit.neonAccentHex === hex ? "white" : "#211e1a",
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </article>
        </div>
      </World2Popup>}

      {legacyPanel && <World2Popup title={({ tasks: "🧭 做什么", phone: "📱 湾区生活手机", menu: "☰ 菜单与设置", feed: "🏘️ 城市动态", locals: "🧑‍🤝‍🧑 街坊在线", chat: "💬 城市聊天", ranks: "🏆 城市排行", parties: "🎉 街区组局", gigs: "💼 同城零工", career: "🧭 求职与职业", lifepaths: "🎭 湾区十种人生体验", stamps: "🎫 城市集章", store: "✨ 外观商店", guide: "📖 湾区图鉴与操作" } as const)[legacyPanel]} onClose={() => setLegacyPanel(null)} mobileUi={mobileUi} width={580}>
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
          {legacyPanel === "phone" && <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>{([["🎭", "湾区十种人生", "lifepaths"], ["🧭", "今日任务", "tasks"], ["🏘️", "城市动态", "feed"], ["🧑‍🤝‍🧑", "街坊", "locals"], ["💬", "城市聊天", "chat"], ["💼", "找工作", "career"], ["🧰", "同城零工", "gigs"], ["🎉", "街区组局", "parties"], ["🏆", "城市排行", "ranks"], ["🎫", "地铁集章", "stamps"], ["🚄", "湾区出行", "transit"], ["✨", "外观商店", "store"]] as const).map(([icon, label, panel]) => <button key={label} type="button" onClick={() => { if (panel === "transit") { setLegacyPanel(null); setCityTransitOpen(true); } else openLegacyPanel(panel); }} style={{ ...legacyCardStyle, textAlign: "left", cursor: "pointer" }}>{icon}　<b>{label}</b></button>)}</div>}
          {legacyPanel === "lifepaths" && (() => {
            const curXp = careerXp[activeLifePath.id] ?? 0;
            const rank = careerRankFor(activeLifePath, curXp);
            const weatherBonus = (activeLifePath.id === "gba_courier_king" || activeLifePath.id === "sf_express_courier" || activeLifePath.id === "ridehail_driver") ? activeClimate.deliveryMult : 1;
            const actualPay = Math.round(activeLifePath.shiftPay * rank.mult * weatherBonus);
            return <div style={{ display: "grid", gap: 10 }}>
            <div style={{ ...legacyCardStyle, background: "#14202e", color: "#f5f8fc", borderColor: "#d9a441" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <b style={{ fontSize: 16 }}>{activeLifePath.emoji} {activeLifePath.title}</b>
                <span style={{ fontSize: 12, color: "#f6c945", fontWeight: 800 }}>{activeLifePath.cityOrigin}</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "6px 0", fontSize: 12, flexWrap: "wrap" }}>
                <span style={{ padding: "2px 9px", borderRadius: 99, background: "#d9a441", color: "#141d29", fontWeight: 900 }}>
                  Lv.{rank.level} {rank.title}
                </span>
                <span style={{ color: "#88f7ff", fontWeight: 700 }}>收益倍率 ×{rank.mult.toFixed(1)}</span>
                <span style={{ color: "#9db0c7" }}>{rank.nextXp ? `距晋升还差 ${rank.nextXp - curXp} 次实战` : "🏆 已登顶行业大佬！"}</span>
              </div>
              <p style={{ margin: "4px 0 8px", fontSize: 13, lineHeight: 1.55, color: "#d5e3f2" }}>{activeLifePath.tagline}</p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
                {activeLifePath.perks.map((perk) => <span key={perk} style={{ padding: "2px 8px", borderRadius: 999, background: "rgba(217,164,65,0.2)", border: "1px solid rgba(217,164,65,0.45)", color: "#ffe194", fontSize: 11, fontWeight: 700 }}>✦ {perk}</span>)}
              </div>
              <button type="button" onClick={() => {
                const game = gameRef.current;
                if (!game) return;
                if (game.needs.energy < activeLifePath.energyCost) {
                  setHud((h) => ({ ...h, toast: `精力不足（需 ${activeLifePath.energyCost} 精力），先去茶楼吃饭或回家休息一下吧` }));
                  return;
                }
                const nextXp = curXp + 1;
                const nextRank = careerRankFor(activeLifePath, nextXp);
                const promoted = nextRank.level > rank.level;
                setCareerXp((prev) => {
                  const updated = { ...prev, [activeLifePath.id]: nextXp };
                  try { window.localStorage.setItem("gba_career_xp_v1", JSON.stringify(updated)); } catch { /* ignore */ }
                  return updated;
                });
                refreshTradeMarket();
                game.ledger.credit(actualPay);
                game.needs.adjust(activeLifePath.id === "cantonese_chef" || activeLifePath.id === "night_market_boss" || activeLifePath.id === "sanhe_dashen" ? 35 : -6, -activeLifePath.energyCost, activeLifePath.moodBonus);
                setDailyMissions(markDailyMission("work"));
                setHud((h) => ({
                  ...h,
                  money: game.ledger.money,
                  hunger: game.needs.hunger,
                  energy: game.needs.energy,
                  mood: game.needs.mood,
                  toast: promoted
                    ? `🏆 行业晋升！【Lv.${nextRank.level} ${nextRank.title}】（收益 ×${nextRank.mult.toFixed(1)}）· 入账 ¥${actualPay}`
                    : `${activeLifePath.outcomeToast.replace(`¥${activeLifePath.shiftPay}`, `¥${actualPay}`)}`,
                }));
                setLegacyPanel(null);
              }} style={{ ...btnStyle, width: "100%", background: "#d9a441", color: "#141d29", fontWeight: 900 }}>
                ⚡ 立即开工：{activeLifePath.dailyAction}（+¥{actualPay} · 心情 +{activeLifePath.moodBonus}）
              </button>
            </div>
            {/* Live Shuibei Gold / Huaqiangbei Shanzhai & GPU / HK Daigou Arbitrage Terminal */}
            <div style={{ ...legacyCardStyle, background: "#fffbeb", borderColor: "#f59e0b" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <b style={{ fontSize: 13.5, color: "#92400e" }}>🪙 水贝买金 · 华强北倒货 · 深港代购实时行情</b>
                <button type="button" onClick={refreshTradeMarket} style={{ ...btnStyle, padding: "3px 9px", fontSize: 11, background: "#fef3c7", color: "#92400e", borderColor: "#f59e0b" }}>🔄 刷新行情</button>
              </div>
              <div style={{ display: "grid", gap: 6 }}>
                {GBA_TRADE_GOODS.map((good) => {
                  const price = tradePrices[good.id] ?? good.basePrice;
                  const diffPct = Math.round(((price - good.basePrice) / good.basePrice) * 100);
                  const holding = tradeBag[good.id] ?? { qty: 0, avgCost: 0 };
                  return (
                    <div key={good.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, padding: "6px 8px", borderRadius: 8, background: "rgba(255,255,255,0.86)", border: "1px solid #fde68a", fontSize: 12 }}>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <b>{good.emoji} {good.name}</b>
                        <div style={{ fontSize: 11, color: "#6b5b47" }}>
                          现价 <b style={{ color: diffPct >= 0 ? "#dc2626" : "#16a34a" }}>¥{price}/{good.unit}</b> ({diffPct >= 0 ? `+${diffPct}%` : `${diffPct}%`}) · 持仓 <b>{holding.qty}</b>{holding.qty > 0 ? ` (均价 ¥${holding.avgCost})` : ""}
                        </div>
                      </div>
                      <button type="button" onClick={() => {
                        const game = gameRef.current;
                        if (!game) return;
                        if (game.ledger.money < price) {
                          setHud((h) => ({ ...h, toast: `现金不足（需要 ¥${price}），先打工或领补贴再来扫货` }));
                          return;
                        }
                        game.ledger.debit(price);
                        setTradeBag((prev) => {
                          const cur = prev[good.id] ?? { qty: 0, avgCost: 0 };
                          const nextQty = cur.qty + 1;
                          const nextAvg = Math.round((cur.avgCost * cur.qty + price) / nextQty);
                          const updated = { ...prev, [good.id]: { qty: nextQty, avgCost: nextAvg } };
                          try { window.localStorage.setItem("gba_trade_bag_v1", JSON.stringify(updated)); } catch { /* ignore */ }
                          return updated;
                        });
                        setHud((h) => ({ ...h, money: game.ledger.money, toast: `📦 已按 ¥${price} 购入 1 ${good.unit}【${good.name}】` }));
                      }} style={{ ...btnStyle, padding: "4px 8px", fontSize: 11, background: "#059669", color: "#fff" }}>买入</button>
                      <button type="button" disabled={holding.qty <= 0} onClick={() => {
                        const game = gameRef.current;
                        if (!game || holding.qty <= 0) return;
                        const profit = price - holding.avgCost;
                        game.ledger.credit(price);
                        setTradeBag((prev) => {
                          const cur = prev[good.id] ?? { qty: 0, avgCost: 0 };
                          const nextQty = Math.max(0, cur.qty - 1);
                          const updated = { ...prev, [good.id]: { qty: nextQty, avgCost: nextQty > 0 ? cur.avgCost : 0 } };
                          try { window.localStorage.setItem("gba_trade_bag_v1", JSON.stringify(updated)); } catch { /* ignore */ }
                          return updated;
                        });
                        setHud((h) => ({ ...h, money: game.ledger.money, toast: `💰 卖出 1 ${good.unit}【${good.name}】入账 ¥${price}（净赚 ${profit >= 0 ? `+¥${profit}` : `-¥${Math.abs(profit)}`}）` }));
                      }} style={{ ...btnStyle, padding: "4px 8px", fontSize: 11, background: holding.qty > 0 ? "#dc2626" : "#d6d3d1", color: "#fff" }}>卖出</button>
                    </div>
                  );
                })}
              </div>
            </div>
            {/* Guangdong Climate Events (8号风球/龙舟水/回南天) + GBA Random Encounters & Festivals */}
            <div style={{ ...legacyCardStyle, background: "#f0f9ff", borderColor: "#7dd3fc" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, marginBottom: 6 }}>
                <b style={{ fontSize: 13.5, color: "#0c4a6e" }}>{activeClimate.emoji} 湾区气象与奇遇：{activeClimate.name}</b>
                <button type="button" onClick={() => {
                  const idx = (GBA_CLIMATE_EVENTS.findIndex((c) => c.id === climateEventId) + 1) % GBA_CLIMATE_EVENTS.length;
                  const next = GBA_CLIMATE_EVENTS[idx]!;
                  setClimateEventId(next.id);
                  if (next.id === "typhoon8" || next.id === "dragonboat_rain") weatherToggleRef.current();
                  setHud((h) => ({ ...h, toast: `${next.emoji} 湾区气象切换：【${next.name}】${next.desc}` }));
                }} style={{ ...btnStyle, padding: "3px 9px", fontSize: 11, background: "#e0f2fe", color: "#0369a1", borderColor: "#38bdf8" }}>🌀 切换气象</button>
              </div>
              <div style={{ fontSize: 11.5, color: "#334155", marginBottom: 8 }}>{activeClimate.desc}</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                <button type="button" onClick={() => {
                  const game = gameRef.current;
                  if (!game) return;
                  const ev = GBA_RANDOM_ENCOUNTERS[Math.floor(Math.random() * GBA_RANDOM_ENCOUNTERS.length)]!;
                  if (ev.cash > 0) game.ledger.credit(ev.cash);
                  game.needs.enjoy(0, ev.mood);
                  setHud((h) => ({ ...h, money: game.ledger.money, mood: game.needs.mood, toast: ev.toast }));
                }} style={{ ...btnStyle, padding: "5px 10px", fontSize: 11.5, background: "#0284c7", color: "#fff" }}>
                  🎲 触发湾区奇遇 / 相亲角 / 龙舟花市
                </button>
                <button type="button" onClick={() => {
                  window.dispatchEvent(new KeyboardEvent("keydown", { key: "k" }));
                  setHud((h) => ({ ...h, toast: "🎆 深圳湾/维港跨年千架无人机与烟花大秀已燃放！" }));
                  setLegacyPanel(null);
                }} style={{ ...btnStyle, padding: "5px 10px", fontSize: 11.5, background: "#7c3aed", color: "#fff" }}>
                  🎆 跨年维港烟花秀
                </button>
              </div>
            </div>
            {/* Ultimate GBA Real-Estate Asset Ladder (links directly to home-designer 3D villas!) */}
            <div style={{ ...legacyCardStyle, background: "#f0fdf4", borderColor: "#86efac" }}>
              <b style={{ fontSize: 13.5, color: "#14532d", display: "block", marginBottom: 6 }}>🏡 湾区置业成长线（握手楼 → 买下 home-designer 度假别墅）</b>
              <div style={{ display: "grid", gap: 6 }}>
                {GBA_PROPERTY_TIERS.map((prop) => {
                  const ownedIdx = GBA_PROPERTY_TIERS.findIndex((p) => p.id === ownedPropertyId);
                  const thisIdx = GBA_PROPERTY_TIERS.findIndex((p) => p.id === prop.id);
                  const owned = thisIdx <= ownedIdx;
                  return (
                    <div key={prop.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, padding: "6px 8px", borderRadius: 8, background: "rgba(255,255,255,0.88)", border: "1px solid #bbf7d0", fontSize: 12 }}>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <b>{prop.emoji} {prop.name}</b>
                        <div style={{ fontSize: 11, color: "#4b5563" }}>{prop.desc}</div>
                      </div>
                      {owned ? (
                        <button type="button" onClick={() => {
                          if (gameRef.current?.enterFilmSet?.({ id: prop.id, name: prop.name, layout: prop.layout, role: "home", w: prop.w, d: prop.d, h: prop.h })) {
                            setLegacyPanel(null);
                          }
                        }} style={{ ...btnStyle, padding: "4px 9px", fontSize: 11, background: "#0d7377", color: "#fff" }}>🚪 回家看看</button>
                      ) : (
                        <button type="button" onClick={() => {
                          const game = gameRef.current;
                          if (!game) return;
                          if (game.ledger.money < prop.price) {
                            setHud((h) => ({ ...h, toast: `首付还差 ¥${(prop.price - game.ledger.money).toLocaleString()}，去炒水贝金或干大单攒钱吧！` }));
                            return;
                          }
                          game.ledger.debit(prop.price);
                          setOwnedPropertyId(prop.id);
                          try { window.localStorage.setItem("gba_owned_property_v1", prop.id); } catch { /* ignore */ }
                          setHud((h) => ({ ...h, money: game.ledger.money, toast: `🎉 恭喜买下【${prop.name}】！点击「🚪 回家看看」即可走进你的 3D 豪宅！` }));
                        }} style={{ ...btnStyle, padding: "4px 9px", fontSize: 11, background: "#16a34a", color: "#fff" }}>买下 ¥{prop.price.toLocaleString()}</button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
            <div style={{ fontSize: 12, fontWeight: 800, color: "#6a5f52" }}>🎭 湾区 {GBA_LIFE_PATHS.length} 种职业人生（涵盖港澳深广莞惠江肇 · 科技/商海/公职/医教/学生/新农人/三和大神）</div>
            <div style={{ display: "grid", gap: 8 }}>
              {GBA_LIFE_PATHS.map((path: BayLifePath) => {
                const selected = path.id === activeLifePath.id;
                const pRank = careerRankFor(path, careerXp[path.id] ?? 0);
                return (
                  <article key={path.id} style={{ ...legacyCardStyle, borderColor: selected ? "#d9a441" : "#ded4c6", background: selected ? "#fff9eb" : "rgba(255,255,255,.78)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                      <b>{path.emoji} {path.title}</b>
                      <span style={{ fontSize: 11.5, fontWeight: 800, color: "#168557" }}>Lv.{pRank.level} {pRank.title} · ¥{Math.round(path.shiftPay * pRank.mult)}/次</span>
                    </div>
                    <div style={{ fontSize: 11, color: "#786f63", margin: "2px 0 5px", fontWeight: 700 }}>代表主场：{path.cityOrigin}</div>
                    <p style={{ margin: "0 0 8px", fontSize: 12, lineHeight: 1.5, color: "#2d2a26" }}>{path.tagline}</p>
                    <button type="button" onClick={() => {
                      setActiveLifePathId(path.id);
                      void gameRef.current?.applyHeroIdentity?.(path.id);
                      setHud((h) => ({ ...h, toast: `已切换湾区人生身份与专属造型：${path.emoji} ${path.title}` }));
                    }} style={{ ...btnStyle, background: selected ? "#14202e" : "#f3ecdc", color: selected ? "white" : "#211e1a" }}>
                      {selected ? "✓ 当前正在体验此人生" : `切换为「${path.title}」`}
                    </button>
                  </article>
                );
              })}
            </div>
          </div>;
          })()}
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
          {legacyPanel === "store" && <div style={{ display: "grid", gap: 10 }}>
            <div style={{ ...legacyCardStyle, display: "flex", justifyContent: "space-between", alignItems: "center", background: "#14202e", color: "#fff", borderColor: "#d9a441" }}>
              <div>
                <b style={{ fontSize: 15 }}>✨ {legacyStore?.stars ?? 0} 星光 · {accountToken() ? "已登录云存档" : "游客模式"}</b>
                <div style={{ fontSize: 11, color: "#cbd5e1", marginTop: 2 }}>登录注册后同步云端存档、星光外观、会员特权与广告位</div>
              </div>
              <button type="button" onClick={() => setStoreAccountOpen(true)} style={{ ...btnStyle, background: "#d9a441", color: "#141d29", fontWeight: 900 }}>
                {accountToken() ? "👤 账号管理" : "👤 登录 / 注册"}
              </button>
            </div>
            {/* Rewarded Video Ad Monetization Slot */}
            <div style={{ ...legacyCardStyle, background: "#fffbeb", borderColor: "#f59e0b" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <div>
                  <b style={{ fontSize: 13.5, color: "#92400e" }}>🎬 激励广告赞助 · 免费领创业启动金</b>
                  <div style={{ fontSize: 11.5, color: "#6b5b47", marginTop: 2 }}>观看 5 秒品牌赞助展示，立即领取 <b>+¥300 现金 + 精力回满</b></div>
                </div>
                <button type="button" disabled={rewardedAdSec > 0} onClick={startRewardedAd} style={{ ...btnStyle, background: rewardedAdSec > 0 ? "#d6d3d1" : "#f59e0b", color: "#1c1917", fontWeight: 800, flexShrink: 0 }}>
                  {rewardedAdSec > 0 ? `播放中 ${rewardedAdSec}s…` : "▶ 看 5s 领 ¥300"}
                </button>
              </div>
            </div>
            {/* 3D City Billboard / Brand Sponsor Ad Placement */}
            <div style={{ ...legacyCardStyle, background: "#f0f9ff", borderColor: "#38bdf8" }}>
              <b style={{ fontSize: 13.5, color: "#0c4a6e" }}>📢 湾区天际线广告位投放（品牌冠名 / 全城喊话）</b>
              <div style={{ fontSize: 11.5, color: "#0369a1", margin: "4px 0 8px", padding: "6px 8px", borderRadius: 8, background: "rgba(255,255,255,0.85)" }}>
                当前冠名：<b>[{cityBillboardAd.sponsor}]</b> {cityBillboardAd.text}
              </div>
              <div style={{ display: "flex", gap: 6 }}>
                <input
                  value={adDraft}
                  onChange={(e) => setAdDraft(e.target.value)}
                  maxLength={60}
                  placeholder="输入你的广告语或品牌冠名（¥200 置顶全城播报）"
                  style={{ ...legacyInputStyle, flex: 1, minWidth: 0 }}
                />
                <button type="button" disabled={!adDraft.trim()} onClick={() => {
                  const game = gameRef.current;
                  if (!game) return;
                  if (game.ledger.money < 200) {
                    setHud((h) => ({ ...h, toast: "投放全城广告需要 ¥200，可先看 5 秒激励广告领启动金！" }));
                    return;
                  }
                  game.ledger.debit(200);
                  const nextAd = { sponsor: localPlayerIdentity().name || "湾区广告主", text: adDraft.trim() };
                  setCityBillboardAd(nextAd);
                  setAdDraft("");
                  try { window.localStorage.setItem("gba_city_billboard_ad_v1", JSON.stringify(nextAd)); } catch { /* ignore */ }
                  setHud((h) => ({ ...h, money: game.ledger.money, toast: `📢 全城广告已上线！【${nextAd.sponsor}】${nextAd.text}` }));
                }} style={{ ...btnStyle, background: "#0284c7", color: "#fff", flexShrink: 0 }}>投放 ¥200</button>
              </div>
            </div>
            {legacyStore?.ok ? legacyStore.shop.map((item) => {
              const owned = legacyStore.owned.includes(item.id);
              return <div key={item.id} style={{ ...legacyCardStyle, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}><span><b>{item.label}</b><small style={{ display: "block", ...legacyDimStyle }}>{item.stars} ✨</small></span>{owned ? <button type="button" onClick={() => void equipLegacyLook(legacyStore.equipped === item.id ? null : item.id)} style={btnStyle}>{legacyStore.equipped === item.id ? "已装备" : "装备"}</button> : <button type="button" onClick={() => void buyLegacyLook(item.id)} disabled={legacyStore.stars < item.stars} style={{ ...btnStyle, opacity: legacyStore.stars < item.stars ? 0.5 : 1 }}>购买</button>}</div>;
            }) : <div style={legacyCardStyle}>{accountToken() ? "正在载入账号商店…" : "登录后可购买并装备昵称颜色、湾区黑卡称号与外观。"}</div>}
          </div>}
          {legacyPanel === "guide" && <div style={{ display: "grid", gap: 8 }}><div style={legacyCardStyle}><b>{GBA_REGION_NAMES[regionId]}街区</b><p style={{ margin: "5px 0 0", lineHeight: 1.6 }}>{regionId === cityId ? CITY_DISTRICT_COPY[cityId] : `${GBA_REGION_NAMES[regionId]}区域当前加载 OSM 道路与建筑数据；生活地点和室内内容仍在建设中。`}</p></div><div style={legacyCardStyle}><b>移动与驾驶</b><p style={{ margin: "5px 0 0", lineHeight: 1.6 }}>WASD / 方向键移动，Shift 奔跑，空格跳跃；E 互动，上下车。手机用左摇杆移动，拖动屏幕转动镜头。</p></div><div style={legacyCardStyle}><b>湾区生活</b><p style={{ margin: "5px 0 0", lineHeight: 1.6 }}>到办公室上班、到店消费、接配送单；走到住宅门口租房，再用家具面板装修。地图、昼夜、天气和地下层按钮在底部工具栏。</p></div><button type="button" onClick={goBackTo10} style={btnStyle}>查看 1.0 完整图鉴</button></div>}
        </div>
        </div>
      </World2Popup>}

      {talk && <World2Popup title={`${talk.npc.emoji} ${talk.npc.name}`} onClose={() => { stopSpeech(); setTalk(null); }} mobileUi={mobileUi} width={480}>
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

      {shopOpen && (gameRef.current?.interiors?.current?.layout === "market" || gameRef.current?.interiors?.current?.layout === "mall") && (() => {
        const cur = gameRef.current!.interiors!.current!;
        const isMarket = cur.layout === "market";
        const items = getCommercialShopCatalog(isMarket ? "market" : "mall", regionId);
        const alreadyTasted = !!tastedStoreIds[cur.id];
        const cartEntries = items
          .map((item) => ({ item, qty: mallCart[item.id] ?? 0 }))
          .filter((e) => e.qty > 0);
        const cartRawTotal = cartEntries.reduce((s, e) => s + e.item.price * e.qty, 0);
        const cartCount = cartEntries.reduce((s, e) => s + e.qty, 0);
        const hasMemberDiscount = cartRawTotal >= 150;
        const cartFinalTotal = hasMemberDiscount ? Math.round(cartRawTotal * 0.9) : cartRawTotal;
        return (
          <World2Popup
            title={`${isMarket ? "🛒" : "🏬"} ${cur.name} · ${GBA_REGION_NAMES[regionId]}专柜`}
            onClose={() => { setShopOpen(false); setMallCart({}); }}
            mobileUi={mobileUi}
            width={520}
          >
            <div style={{ display: "grid", gap: 8, maxHeight: 460, overflowY: "auto", paddingRight: 2 }}>
              <div style={{ ...legacyCardStyle, display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ fontSize: 12, opacity: 0.92 }}>
                  {isMarket
                    ? `🧺 货架自选购物车（满 ¥150 享会员 9 折）· ${GBA_REGION_NAMES[regionId]}特产专柜`
                    : `✨ 旗舰商超自助扫码结账（满 ¥150 享 9 折）· 餐饮/潮牌/手信一站购齐`}
                </span>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    disabled={alreadyTasted}
                    style={{ ...btnStyle, fontSize: 12, opacity: alreadyTasted ? 0.5 : 1 }}
                    onClick={() => {
                      const game = gameRef.current;
                      if (!game || alreadyTasted) return;
                      game.needs.enjoy(10, 8);
                      setTastedStoreIds((prev) => ({ ...prev, [cur.id]: true }));
                      sfx("chime");
                      syncNeeds(`🍽️ 在「${cur.name}」熟食试吃台免费试吃！饱腹+10 心情+8`);
                    }}
                  >
                    {alreadyTasted ? "✅ 已免费试吃" : "🍽️ 免费试吃台"}
                  </button>
                  <button
                    type="button"
                    style={{ ...btnStyle, fontSize: 12 }}
                    onClick={() => {
                      const game = gameRef.current;
                      if (!game) return;
                      const pay = 48 + Math.floor(Math.random() * 24);
                      game.ledger.credit(pay);
                      game.needs.enjoy(-6, 10);
                      sfx("chime");
                      syncNeeds(`🛵 已完成「${cur.name}」同城生鲜闪送跑腿单，赚取配送费 +¥${pay}！`);
                    }}
                  >
                    🛵 接商超闪送单 (+¥50~70)
                  </button>
                </div>
              </div>
              {items.map((item) => {
                const qty = mallCart[item.id] ?? 0;
                return (
                  <article
                    key={item.id}
                    style={{ ...legacyCardStyle, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}
                  >
                    <span>
                      <b>{item.emoji} {item.name}</b>
                      {item.category === "specialty" && (
                        <span style={{ marginLeft: 6, fontSize: 11, padding: "1px 6px", borderRadius: 999, background: "rgba(245,158,11,0.22)", color: "#fbbf24" }}>
                          {GBA_REGION_NAMES[regionId]}特产
                        </span>
                      )}
                      <small style={{ display: "block", ...legacyDimStyle }}>
                        {item.desc}（{item.hunger > 0 ? `饱腹+${item.hunger} ` : ""}心情+{item.mood}）
                      </small>
                    </span>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <button
                        type="button"
                        style={{ ...btnStyle, padding: "4px 8px", fontSize: 12 }}
                        onClick={() => setMallCart((prev) => ({ ...prev, [item.id]: (prev[item.id] ?? 0) + 1 }))}
                      >
                        🛒 {qty > 0 ? `×${qty} +1` : "+加购"}
                      </button>
                      <button
                        type="button"
                        disabled={hud.money < item.price}
                        style={{ ...btnStyle, whiteSpace: "nowrap", opacity: hud.money < item.price ? 0.5 : 1 }}
                        onClick={() => {
                          const game = gameRef.current;
                          if (!game) return;
                          if (!game.ledger.debit(item.price)) { syncNeeds("余额不足"); return; }
                          game.needs.enjoy(item.hunger, item.mood);
                          sfx("chime");
                          syncNeeds(`${item.emoji} 已购买「${item.name}」· ¥${item.price}（心情+${item.mood}${item.hunger > 0 ? ` 饱腹+${item.hunger}` : ""}）`);
                        }}
                      >
                        ¥{item.price}
                      </button>
                    </div>
                  </article>
                );
              })}
              {cartCount > 0 && (
                <div style={{ ...legacyCardStyle, position: "sticky", bottom: 0, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, background: "rgba(15,23,42,0.96)", border: "1px solid rgba(56,189,248,0.45)" }}>
                  <span style={{ fontSize: 13 }}>
                    <b>🧾 购物车 {cartCount} 件</b> · 合计 <b>¥{cartFinalTotal}</b>
                    {hasMemberDiscount && <span style={{ marginLeft: 6, color: "#34d399", fontSize: 11 }}>已享满¥150 会员9折！</span>}
                  </span>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button type="button" style={{ ...btnStyle, opacity: 0.75 }} onClick={() => setMallCart({})}>清空</button>
                    <button
                      type="button"
                      disabled={hud.money < cartFinalTotal}
                      style={{ ...btnStyle, background: "#0284c7", opacity: hud.money < cartFinalTotal ? 0.5 : 1 }}
                      onClick={() => {
                        const game = gameRef.current;
                        if (!game) return;
                        if (!game.ledger.debit(cartFinalTotal)) { syncNeeds("余额不足"); return; }
                        let totalH = 0;
                        let totalM = 0;
                        for (const e of cartEntries) {
                          totalH += e.item.hunger * e.qty;
                          totalM += e.item.mood * e.qty;
                        }
                        game.needs.enjoy(Math.min(100, totalH), Math.min(100, totalM));
                        setMallCart({});
                        sfx("chime");
                        syncNeeds(`🧾 滴！自助收银扫码结账成功：${cartCount} 件商品实付 ¥${cartFinalTotal}${hasMemberDiscount ? "（会员9折）" : ""}，心情+${Math.min(100, totalM)}！`);
                      }}
                    >
                      📲 扫码结账 ¥{cartFinalTotal}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </World2Popup>
        );
      })()}
      {shopOpen && gameRef.current && gameRef.current.interiors?.current?.layout !== "market" && gameRef.current.interiors?.current?.layout !== "mall" && <World2Popup title={`🧋 ${gameRef.current.interiors?.current?.id.startsWith("commercial:") ? gameRef.current.interiors.current.name : gameRef.current.shop.name}`} onClose={() => setShopOpen(false)} mobileUi={mobileUi} width={480}>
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
      {storeAccountOpen && <AccountModal en={false} playerId={localPlayerIdentity().playerId} saveKey="shhr-pc-save-v1" onClose={() => setStoreAccountOpen(false)} toast={(message) => setHud((h) => ({ ...h, toast: message }))} onChange={(loggedIn) => { setLegacyStoreRefresh((value) => value + 1); if (loggedIn) setStoreAccountOpen(false); }} />}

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

      {transitPlannerTarget && (() => {
        const findNearestStation = (px: number, pz: number) => {
          let bestName: string | null = null;
          let bestD2 = Infinity;
          for (const [name, st] of metroStations) {
            const d2 = (st.x - px) ** 2 + (st.z - pz) ** 2;
            if (d2 < bestD2) { bestD2 = d2; bestName = name; }
          }
          return bestName;
        };
        const nearFrom = findNearestStation(livePose.x, livePose.z);
        const nearTo = findNearestStation(transitPlannerTarget.x, transitPlannerTarget.z);
        const metroRoute = nearFrom && nearTo && nearFrom !== nearTo ? findStationRoute(cityId, nearFrom, nearTo) : null;
        const distKm = Math.hypot(transitPlannerTarget.x - livePose.x, transitPlannerTarget.z - livePose.z) / 1000;
        const plans = planGbaPublicTransit({
          fromX: livePose.x,
          fromZ: livePose.z,
          toX: transitPlannerTarget.x,
          toZ: transitPlannerTarget.z,
          destName: transitPlannerTarget.name,
          regionName: GBA_REGION_NAMES[regionId],
          hourOfDay: hourRef.current,
          nearestFromStation: nearFrom ? metroStationLabel(nearFrom) : null,
          nearestToStation: nearTo ? metroStationLabel(nearTo) : null,
          metroStationsCount: metroRoute?.stations.length,
          metroFare: metroRoute?.fare,
          metroSummary: metroRoute?.summary,
        });
        const boardOption = (opt: TransitOption) => {
          if (!opt.operating) {
            setHud((h) => ({ ...h, toast: `🌙 ${opt.closedReason ?? `${opt.label}当前停运`}` }));
            return;
          }
          const target = transitPlannerTarget;
          setTransitPlannerTarget(null);
          const game = gameRef.current;
          if (!game) return;
          if (game.ledger.money < opt.fareYuan) {
            setHud((h) => ({ ...h, toast: `余额不足 ¥${opt.fareYuan}，无法购买「${opt.label}」车票` }));
            return;
          }
          // Map every transit planner option to its authentic 3D cabin interior ride (metro/bus/taxi/ferry/plane)!
          const tripKind: TripKind =
            opt.mode === "taxi" ? "taxi"
              : opt.mode === "bus" || opt.mode === "coach" ? "bus"
              : opt.mode === "ferry" ? "ferry"
              : opt.mode === "flight" ? "plane"
              : "metro"; // metro, intercity, train, hsr -> 3D rail carriage interior!
          const fromStop: TripStop = {
            x: livePose.x,
            z: livePose.z,
            name: nearFrom ?? "当前上车点",
            altitude: tripKind === "plane" ? 160 : undefined,
          };
          const toStop: TripStop = {
            x: target.x,
            z: target.z,
            name: target.name,
            altitude: tripKind === "plane" ? 160 : undefined,
          };
          const onArrived = () => {
            hourRef.current = (hourRef.current + opt.etaMin / 60) % 24;
            const meta = loadMeta();
            bump(meta, "rides", 1);
            saveMeta(meta);
            setWaypoint(null);
            setHud((h) => ({
              ...h,
              money: game.ledger.money,
              toast: `${opt.icon} 已乘坐「${opt.label} · ${opt.lineBadge}」抵达「${target.name}」（耗时 ${opt.etaMin} 分钟 · 票价 ¥${opt.fareYuan}）`,
            }));
          };
          void game.startTransitRide?.(tripKind, [fromStop, toStop], opt.fareYuan, onArrived).then((started) => {
            if (started) {
              setHud((h) => ({
                ...h,
                money: game.ledger.money,
                toast: `${opt.icon} 已登乘「${opt.label} · ${opt.lineBadge}」3D 实景车厢，正在前往「${target.name}」…`,
              }));
            } else {
              // Fallback only if 3D ride model cannot start
              if (game.ledger.debit(opt.fareYuan)) {
                travelRef.current?.(target.x, target.z);
                onArrived();
              }
            }
          });
        };
        return (
          <World2Popup
            title={`🚆 前往「${transitPlannerTarget.name}」· 公共交通编排`}
            onClose={() => setTransitPlannerTarget(null)}
            mobileUi={mobileUi}
            width={540}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, color: "var(--dim)", marginBottom: 10, padding: "6px 10px", borderRadius: 10, background: "var(--surface2)" }}>
              <span>🕒 当前湾区时间 <b>{formatGameClock(hourRef.current)}</b></span>
              <span>📍 直线距离 <b>{distKm < 1 ? `${Math.round(distKm * 1000)} 米` : `${distKm.toFixed(1)} 公里`}</b></span>
            </div>
            <div style={{ display: "grid", gap: 8, maxHeight: "62vh", overflowY: "auto", paddingRight: 2 }}>
              {plans.map((opt) => (
                <button
                  key={opt.mode}
                  type="button"
                  onClick={() => boardOption(opt)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    padding: "10px 12px",
                    borderRadius: 12,
                    border: opt.recommended ? "1.5px solid #2563eb" : "1px solid var(--line)",
                    background: opt.operating ? (opt.recommended ? "rgba(37,99,235,0.08)" : "var(--surface)") : "rgba(148,163,184,0.12)",
                    opacity: opt.operating ? 1 : 0.68,
                    textAlign: "left",
                    cursor: "pointer",
                    color: "var(--text)",
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 16 }}>{opt.icon}</span>
                      <b style={{ fontSize: 13 }}>{opt.label}</b>
                      <span style={{ fontSize: 11, padding: "1px 7px", borderRadius: 999, background: "rgba(37,99,235,0.14)", color: "#1d4ed8", fontWeight: 700 }}>{opt.lineBadge}</span>
                      {opt.recommended && opt.operating && (
                        <span style={{ fontSize: 10, padding: "1px 6px", borderRadius: 999, background: "#2563eb", color: "#fff", fontWeight: 800 }}>推荐</span>
                      )}
                      {!opt.operating && (
                        <span style={{ fontSize: 10, padding: "1px 6px", borderRadius: 999, background: "#475569", color: "#fff", fontWeight: 800 }}>🌙 已停运</span>
                      )}
                    </div>
                    <div style={{ fontSize: 11, color: "var(--dim)", marginTop: 3 }}>
                      {opt.operating ? opt.summary : opt.closedReason}
                    </div>
                    <div style={{ fontSize: 10, color: "var(--dim)", marginTop: 2 }}>
                      营运时间：{opt.operatingHours}
                    </div>
                  </div>
                  <div style={{ textAlign: "right", flexShrink: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 900, color: opt.operating ? "#b45309" : "#64748b" }}>¥{opt.fareYuan}</div>
                    <div style={{ fontSize: 11, color: "var(--dim)" }}>约 {opt.etaMin} 分钟</div>
                  </div>
                </button>
              ))}
            </div>
          </World2Popup>
        );
      })()}

      {borderCrossing && (
        <div
          style={{
            position: "fixed",
            top: 66,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 75,
            width: "min(440px, calc(100vw - 24px))",
            borderRadius: 16,
            padding: "14px 16px",
            background: "linear-gradient(145deg, rgba(15, 23, 42, 0.94), rgba(12, 34, 66, 0.94))",
            border: "1px solid rgba(56, 189, 248, 0.45)",
            boxShadow: "0 14px 36px rgba(0, 0, 0, 0.45)",
            color: "#f8fafc",
            backdropFilter: "blur(12px)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 6 }}>
            <span style={{ fontSize: 13, fontWeight: 800, color: "#38bdf8" }}>🛂 {borderCrossing.portName}</span>
            <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 999, background: "rgba(56, 189, 248, 0.18)", color: "#bae6fd" }}>
              {borderCrossing.directionLabel}
            </span>
          </div>
          <div style={{ fontSize: 12, color: "#cbd5e1", marginBottom: 10 }}>
            {borderCrossing.stage === "enter_hall" && `请走向前方 e-道自助通关闸机，按 [E] 或点击下方按钮刷电子港澳通行证入境【${borderCrossing.toName}】。`}
            {borderCrossing.stage === "scanning" && "🪪 正在核验电子港澳通行证芯片 · 人脸与指纹生物比对中…"}
            {borderCrossing.stage === "cleared" && `✅ 核验通过！e-道蓝灯转绿放行，正在出关前往【${borderCrossing.toName}】…`}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              disabled={borderCrossing.stage !== "enter_hall"}
              onClick={() => performBorderScan(borderCrossing)}
              style={{
                flex: 1,
                border: "none",
                borderRadius: 10,
                padding: "9px 12px",
                fontWeight: 800,
                fontSize: 13,
                cursor: borderCrossing.stage === "enter_hall" ? "pointer" : "default",
                background: borderCrossing.stage === "cleared"
                  ? "linear-gradient(90deg, #10b981, #059669)"
                  : "linear-gradient(90deg, #0284c7, #2563eb)",
                color: "#ffffff",
              }}
            >
              {borderCrossing.stage === "enter_hall" ? "🛂 刷港澳通行证过关 [E]" : borderCrossing.stage === "scanning" ? "⏳ 生物核验中…" : "✅ 绿灯放行！"}
            </button>
            <button
              type="button"
              onClick={() => finishBorderCrossing(borderCrossing)}
              style={{
                borderRadius: 10,
                padding: "9px 12px",
                fontWeight: 700,
                fontSize: 12,
                cursor: "pointer",
                background: "rgba(255, 255, 255, 0.1)",
                border: "1px solid rgba(255, 255, 255, 0.2)",
                color: "#e2e8f0",
              }}
            >
              ⚡ 跳过直达
            </button>
          </div>
        </div>
      )}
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

          <button
            type="button"
            onClick={onStowVehicle}
            style={{
              width: "100%", marginBottom: 9, padding: "9px 12px", borderRadius: 10,
              border: "1px solid rgba(245,158,11,0.55)", background: "rgba(120,53,15,0.16)",
              color: "var(--text)", fontWeight: 800, fontSize: 13, cursor: "pointer",
            }}
          >
            🅿️ 收起当前车辆入库（不再占道 / 挡帐篷）
          </button>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 7 }}>
            {gameRef.current.vehicle.availableTypes().map((name) => (
              <button key={name} type="button" onClick={() => onSelectVehicle(name)} className="menu-item" style={{ background: name === hud.vehicleName ? "var(--text)" : "var(--surface)", color: name === hud.vehicleName ? "var(--bg)" : "var(--text)", border: "1px solid var(--line)", cursor: "pointer" }}>
                {name}
              </button>
            ))}
          </div>
          <div style={{ margin: "10px 4px 2px", fontSize: 11, color: "var(--dim)" }}>车辆会停在玩家附近最近的可驾驶道路边；按 F / E 上车，WASD 驾驶，P 键开启 L4 自动驾驶，F / E 下车。</div>
      </World2Popup>}

      {emergencyOpen && <World2Popup title="🚨 湾区城市应急指挥中心 (110 · 119 · 120 · 军车)" onClose={() => setEmergencyOpen(false)} mobileUi={mobileUi} width={480}>
        <div style={{ fontSize: 12, color: "var(--dim)", marginBottom: 10 }}>
          点击下方应急热线即可实时调派 3D 警车、云梯消防车、120 救护车或 5★ 军用装甲车赶赴当前位置。
        </div>
        <div style={{ display: "grid", gap: 8 }}>
          <button
            type="button"
            onClick={() => { emergencyActionRef.current.call110(); setEmergencyOpen(false); }}
            style={{ ...btnStyle, padding: "10px 14px", fontSize: 13.5, display: "flex", justifyContent: "space-between", alignItems: "center", background: "#eef5ff", color: "#123466", borderColor: "#2563eb" }}
          >
            <span><b>🚓 拨打 110 报警</b> · 调派红蓝警灯巡逻警车赶赴现场</span>
            <span style={{ fontSize: 11, fontWeight: 800 }}>110</span>
          </button>
          <button
            type="button"
            onClick={() => { emergencyActionRef.current.call119(); setEmergencyOpen(false); }}
            style={{ ...btnStyle, padding: "10px 14px", fontSize: 13.5, display: "flex", justifyContent: "space-between", alignItems: "center", background: "#fff1ed", color: "#b91c1c", borderColor: "#ea580c" }}
          >
            <span><b>🚒 拨打 119 消防</b> · 调派红色云梯消防车喷水灭火</span>
            <span style={{ fontSize: 11, fontWeight: 800 }}>119</span>
          </button>
          <button
            type="button"
            onClick={() => { emergencyActionRef.current.call120(); setEmergencyOpen(false); }}
            style={{ ...btnStyle, padding: "10px 14px", fontSize: 13.5, display: "flex", justifyContent: "space-between", alignItems: "center", background: "#ecfdf5", color: "#15803d", borderColor: "#16a34a" }}
          >
            <span><b>🚑 拨打 120 急救</b> · 调派红十字救护车现场急救 (+55 HP)</span>
            <span style={{ fontSize: 11, fontWeight: 800 }}>120</span>
          </button>
          <button
            type="button"
            onClick={() => { emergencyActionRef.current.callMilitary(); setEmergencyOpen(false); }}
            style={{ ...btnStyle, padding: "10px 14px", fontSize: 13.5, display: "flex", justifyContent: "space-between", alignItems: "center", background: "#232a1f", color: "#facc15", borderColor: "#657357" }}
          >
            <span><b>🪖 触发 5★ 军车戒严</b> · 调派 2 辆 6×6 炮塔军用装甲车围堵</span>
            <span style={{ fontSize: 11, fontWeight: 800 }}>★★★★★</span>
          </button>
          {lawHud.wantedStars > 0 && (
            <button
              type="button"
              onClick={() => { emergencyActionRef.current.clearWanted(); setEmergencyOpen(false); }}
              style={{ ...btnStyle, padding: "8px 14px", fontSize: 12.5, background: "#f4f1ea", color: "#333", borderColor: "#c8bfb0" }}
            >
              ⭐ 解除通缉与戒严（撤回警车与军车）
            </button>
          )}
        </div>
      </World2Popup>}

      {filmSetMenuOpen && <World2Popup title="🎬 室内设计片场 & 公共场所（25 套高清 PBR）" onClose={() => setFilmSetMenuOpen(false)} mobileUi={mobileUi} width={560}>
        <div style={{ fontSize: 12, color: "#6a5f52", marginBottom: 10 }}>
          涵盖 <b>7 套样板别墅/家装风格</b> + <b>8 套大湾区高频公共场所</b>（支持按 E 吃夜宵得 Buff、深港通关、理发消星、4S 提超跑、领补贴、打电竞）+ <b>10 套都市片场</b>；走到门口按 <b>E</b> 返回街头。
        </div>
        <div style={{ fontSize: 11.5, fontWeight: 700, color: "#b45309", marginBottom: 6 }}>🏙️ 大湾区高频公共场所（8 套 · 均可按 E 互动）</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 7, marginBottom: 12 }}>
          {([
            { id: "pub-cvs", emoji: "🏪", name: "24H 便利店（7-11/美宜佳）", desc: "按 E 吃鱼蛋柠檬茶 · 90s 攻防 Buff", layout: "convenienceStore", role: "lobby", w: 11.5, d: 9.5, h: 3.4 },
            { id: "pub-sz-north", emoji: "🚄", name: "深圳北站 · 宏伟高铁枢纽大厅", desc: "28m 拱形钢桁架穹顶 · 巨幅时刻大屏 · 8组检票闸机", layout: "szNorthHsr", role: "lobby", w: 28.0, d: 22.0, h: 9.5 },
            { id: "pub-baoan-t3", emoji: "✈️", name: "深圳宝安机场 · T3 大飞鱼航站楼", desc: "30m 蜂窝天窗穹顶 · 树形空调柱 · A/B/C值机岛与免税区", layout: "baoanAirportT3", role: "lobby", w: 30.0, d: 22.0, h: 10.0 },
            { id: "pub-metro-hub", emoji: "🚇", name: "深圳地铁 · 超级换乘站厅", desc: "1/4/11号线发光导向梁 · 客服中心 · 8组进站闸机", layout: "metroHubHall", role: "lobby", w: 22.0, d: 16.0, h: 5.5 },
            { id: "pub-bus-term", emoji: "🚌", name: "湾区客运汽车总站大厅", desc: "跨城大巴售票窗 · 4个检票发车口 · 候车休息厅", layout: "busTerminal", role: "lobby", w: 18.0, d: 14.0, h: 5.2 },
            { id: "pub-port", emoji: "🛂", name: "深港跨境口岸联检大厅", desc: "按 E 刷通行证 e 道自助通关深↔港", layout: "borderPort", role: "lobby", w: 14.5, d: 11.0, h: 4.4 },
            { id: "pub-diner", emoji: "🍢", name: "城中村大排档 · 牛肉火锅", desc: "按 E 吃火锅回血 +45 · 攻击 +35%", layout: "nightMarketDiner", role: "lobby", w: 12.0, d: 10.0, h: 3.6 },
            { id: "pub-barber", emoji: "💈", name: "理发店 & 潮牌买手店", desc: "按 E 换潮牌造型 · 消除警方通缉", layout: "barberFashion", role: "lobby", w: 11.5, d: 9.5, h: 3.5 },
            { id: "pub-4s", emoji: "🚗", name: "新能源 4S 店 & 超跑展厅", desc: "按 E 直接提车试驾「前海超跑 GT」", layout: "carShowroom", role: "lobby", w: 14.5, d: 11.5, h: 4.6 },
            { id: "pub-esports", emoji: "🎮", name: "赛博电竞网吧 & 桌球棋牌室", desc: "按 E 打排位赛/桌球 · 赢奖金 +¥180", layout: "esportsLounge", role: "lobby", w: 13.0, d: 10.5, h: 3.6 },
            { id: "pub-bank", emoji: "🏦", name: "湾区银行 & 政务大厅", desc: "按 E 领人才补贴 +¥600 · 结清房租", layout: "bankHall", role: "lobby", w: 13.5, d: 10.5, h: 4.0 },
            { id: "pub-parking", emoji: "🅿️", name: "地下超充停车场 & 车库", desc: "按 E 800V 超充 · 隐蔽甩掉通缉", layout: "undergroundParking", role: "lobby", w: 14.5, d: 11.0, h: 3.6 },
          ] as const).map((set) => (
            <button
              key={set.id}
              type="button"
              onClick={() => {
                if (gameRef.current?.enterFilmSet?.(set)) setFilmSetMenuOpen(false);
              }}
              style={{
                ...legacyCardStyle,
                textAlign: "left",
                cursor: "pointer",
                padding: "8px 10px",
                background: "rgba(255, 251, 235, 0.94)",
                borderColor: "#fde68a",
              }}
            >
              <div style={{ fontWeight: 700, fontSize: 13, color: "#78350f" }}>{set.emoji} {set.name}</div>
              <div style={{ fontSize: 11, color: "#6b5b47", marginTop: 2 }}>{set.desc}</div>
            </button>
          ))}
        </div>
        <div style={{ fontSize: 11.5, fontWeight: 700, color: "#0d7377", marginBottom: 6 }}>🏡 样板别墅 & 家装风格模板（7 套）</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 7, marginBottom: 12 }}>
          {([
            { id: "tpl-villa-resort", emoji: "🏡", name: "度假泳池别墅样板", desc: "大平层会客厅 · 岛台酒柜 · 主卧套房", layout: "villaResort", role: "home", w: 14.5, d: 11.5, h: 4.0 },
            { id: "tpl-villa-glass", emoji: "🏛️", name: "通透玻璃幕墙别墅", desc: "胡桃木挑檐意境 · 轻奢客厅 · 独立书房", layout: "villaGlass", role: "home", w: 14.5, d: 11.5, h: 4.2 },
            { id: "tpl-nordic", emoji: "❄️", name: "北欧轻奢样板间", desc: "奶茶墙面 · 橡木地板 · L型沙发落地灯", layout: "styleNordic", role: "home", w: 12.0, d: 10.0, h: 3.3 },
            { id: "tpl-luxury", emoji: "✨", name: "轻奢现代样板间", desc: "高级灰大理石 · 现代茶几 · 开放餐厨", layout: "styleLuxury", role: "home", w: 12.5, d: 10.2, h: 3.4 },
            { id: "tpl-industrial", emoji: "🧱", name: "工业复古 Loft 样板间", desc: "水泥灰地坪 · 钢架书架 · 咖啡吧台酒墙", layout: "styleIndustrial", role: "home", w: 12.5, d: 10.5, h: 3.8 },
            { id: "tpl-japanese", emoji: "🎋", name: "日式侘寂原木样板间", desc: "原木地板 · 极简会客 · 实木书墙绿植", layout: "styleJapanese", role: "home", w: 11.8, d: 9.8, h: 3.2 },
            { id: "tpl-chinese", emoji: "🏮", name: "新中式雅韵大宅样板", desc: "胡桃木地板 · 博古架书墙 · 典雅餐客厅", layout: "styleChinese", role: "home", w: 12.5, d: 10.2, h: 3.5 },
          ] as const).map((set) => (
            <button
              key={set.id}
              type="button"
              onClick={() => {
                if (gameRef.current?.enterFilmSet?.(set)) setFilmSetMenuOpen(false);
              }}
              style={{
                ...legacyCardStyle,
                textAlign: "left",
                cursor: "pointer",
                padding: "8px 10px",
                background: "rgba(240, 253, 250, 0.92)",
                borderColor: "#99f6e4",
              }}
            >
              <div style={{ fontWeight: 700, fontSize: 13, color: "#134e4a" }}>{set.emoji} {set.name}</div>
              <div style={{ fontSize: 11, color: "#5f6c6b", marginTop: 2 }}>{set.desc}</div>
            </button>
          ))}
        </div>
        <div style={{ fontSize: 11.5, fontWeight: 700, color: "#6a5f52", marginBottom: 6 }}>🎬 常见都市片场（10 套）</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 7 }}>
          {([
            { id: "set-cafe", emoji: "☕", name: "精品咖啡馆片场", desc: "实木吧台 · 意式咖啡机 · 甜品柜 · 卡座", layout: "cafe", role: "shop", w: 12.5, d: 10.5, h: 3.8 },
            { id: "set-restaurant", emoji: "🍽️", name: "广式茶餐厅 / 酒楼片场", desc: "明档吧台 · 酒墙 · 冰柜 · 卡座圆桌", layout: "restaurant", role: "shop", w: 13.5, d: 11.5, h: 4.0 },
            { id: "set-tech-office", emoji: "💼", name: "科技公司办公室片场", desc: "升降工位 · 会议长桌 · 白板 · 机房机柜", layout: "techOffice", role: "office", w: 13.5, d: 11.0, h: 3.8 },
            { id: "set-bar", emoji: "🍸", name: "精酿清吧 / 酒廊片场", desc: "实木吧台 · 发光酒瓶背墙 · 高脚凳 · 暗调灯", layout: "barLounge", role: "shop", w: 12.0, d: 10.0, h: 3.8 },
            { id: "set-apartment", emoji: "🛋️", name: "轻奢精装公寓片场", desc: "L型沙发 · 茶几落地灯 · 厨卫 · 卧室大床", layout: "apartment", role: "home", w: 11.5, d: 9.8, h: 3.2 },
            { id: "set-hotel", emoji: "🏨", name: "五星酒店大堂片场", desc: "大理石前台 · 休息沙发区 · 落地灯 · 绿植", layout: "hotel", role: "lobby", w: 14.0, d: 11.5, h: 4.6 },
            { id: "set-hospital", emoji: "🏥", name: "三甲医院宏伟门诊与急诊大厅", desc: "18m 挑高门诊中庭 · 挂号导诊台 · 病房药房 · 饮水机", layout: "clinic", role: "lobby", w: 18.0, d: 14.0, h: 5.0 },
            { id: "set-school", emoji: "🏫", name: "湾区名校阶梯大礼堂与教室", desc: "18m 阶梯礼堂 · 多媒体讲台 · 书香图书角 · 课桌阵", layout: "classroom", role: "office", w: 18.0, d: 14.0, h: 5.2 },
            { id: "set-mall", emoji: "🛍️", name: "繁华商场中庭片场", desc: "品牌橱窗 · 中庭休闲沙发 · 绿植光廊", layout: "mall", role: "lobby", w: 15.0, d: 12.0, h: 4.8 },
            { id: "set-teahouse", emoji: "🍵", name: "岭南茶室书斋片场", desc: "实木书架 · 功夫茶席 · 盆景雅座", layout: "teahouse", role: "shop", w: 11.0, d: 9.5, h: 3.5 },
          ] as const).map((set) => (
            <button
              key={set.id}
              type="button"
              onClick={() => {
                if (gameRef.current?.enterFilmSet?.(set)) setFilmSetMenuOpen(false);
              }}
              style={{
                ...legacyCardStyle,
                textAlign: "left",
                cursor: "pointer",
                padding: "9px 11px",
                background: "rgba(255,255,255,0.88)",
              }}
            >
              <div style={{ fontWeight: 700, fontSize: 13.5, color: "#1c2430" }}>{set.emoji} {set.name}</div>
              <div style={{ fontSize: 11.5, color: "#685e52", marginTop: 3 }}>{set.desc}</div>
            </button>
          ))}
        </div>
      </World2Popup>}
      {weaponMenuOpen && <World2Popup title="⚔️ 岭南武馆神兵与特警战术武器库" onClose={() => setWeaponMenuOpen(false)} mobileUi={mobileUi} width={500}>
        <div style={{ fontSize: 12, color: "var(--dim)", marginBottom: 8 }}>
          快捷键 <b>1-9 / 0 / - / = / Q</b> 切换 12 款武器（含重机枪/RPG/手雷）；<b>左键 / J</b> 攻击开火；<b>右键</b> 瞄准；<b>R</b> 换弹。
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
          {([
            ["fist", "🥊 触发 NPC 拳脚互殴"],
            ["knife", "⚔️ 触发 NPC 刀战"],
            ["staff", "🥢 触发 NPC 棍战"],
            ["pistol", "🔫 触发 NPC 枪战火拼"],
          ] as const).map(([wk, label]) => (
            <button
              key={wk}
              type="button"
              onClick={() => {
                const game = gameRef.current;
                const pos = game?.character?.position();
                if (!game?.npcs || !pos) return;
                const brawl = game.npcs.startStreetBrawl(pos, wk);
                setWeaponMenuOpen(false);
                if (brawl) {
                  setHud((h) => ({ ...h, toast: `🔥 街头互殴爆发：${brawl.fighterA} vs ${brawl.fighterB}（${label.replace(/^.+触发 NPC /, "")}）！` }));
                }
              }}
              style={{ ...btnStyle, padding: "5px 9px", fontSize: 11.5, background: "#2b1318", color: "#ffd8d8", borderColor: "#e94228" }}
            >
              {label}
            </button>
          ))}
        </div>
        <div style={{ display: "grid", gap: 8 }}>
          {GBA_WEAPONS.map((w) => {
            const active = w.id === equippedWeaponId;
            return (
              <article
                key={w.id}
                style={{
                  ...legacyCardStyle,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10,
                  borderColor: active ? "#e94228" : "#ded4c6",
                  background: active ? "#fff2ec" : "rgba(255,255,255,.82)",
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <b style={{ fontSize: 14 }}>{w.emoji} {w.name}</b>
                    <span style={{ fontSize: 11, padding: "2px 7px", borderRadius: 99, background: "#16222f", color: "#88f7ff", fontWeight: 700 }}>
                      攻击距离 {w.reachM.toFixed(1)}m
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: "#5c5347", marginTop: 3 }}>{w.origin} · {w.description}</div>
                  <div style={{ fontSize: 11, color: "#8a3b1b", fontWeight: 700, marginTop: 4 }}>
                    三段连招：{w.comboMoves.join(" → ")}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    gameRef.current?.urbanLife?.setEquippedWeapon(w.id, gameRef.current?.playerActor?.group);
                    setEquippedWeaponId(w.id);
                    const a = gameRef.current?.urbanLife?.getAmmoState();
                    if (a) setAmmoUi({ ammo: a.ammo, maxAmmo: a.maxAmmo, reloading: a.reloading });
                    setWeaponMenuOpen(false);
                    setHud((h) => ({ ...h, toast: `${w.emoji} 已装备【${w.name}】 · 左键/J 攻击开火 · 右键瞄准${w.magSize ? " · R 换弹" : ""}` }));
                  }}
                  style={{
                    ...btnStyle,
                    background: active ? "#e94228" : "#18222f",
                    color: "white",
                    borderColor: "transparent",
                    flexShrink: 0,
                  }}
                >
                  {active ? "✓ 已装备" : "装备"}
                </button>
              </article>
            );
          })}
        </div>
      </World2Popup>}

      {/* GTA 6 Dynamic Spread Tactical Crosshair (zero-React-render CSS recoil pulse) */}
      {!hud.driving && !hud.inside && !mapView && (equippedWeapon.category === "firearm" || equippedWeapon.id === "taser_gun" || aiming) && (
        <div
          ref={crosshairElRef}
          aria-hidden="true"
          style={{
            position: "absolute",
            left: "50%",
            top: "47%",
            transform: "translate(-50%, -50%) scale(1)",
            transition: "transform 85ms ease-out",
            zIndex: 35,
            pointerEvents: "none",
            width: 64,
            height: 64,
          }}
        >
          {(() => {
            const gap = aiming ? 5 : 10;
            const col = hitMarker ? "#ff3b5c" : aiming ? "#fef08a" : "rgba(255,255,255,0.88)";
            const common: React.CSSProperties = {
              position: "absolute",
              background: col,
              boxShadow: "0 0 4px rgba(0,0,0,0.85)",
            };
            return (
              <>
                <div style={{ ...common, left: 31, top: 31, width: 2, height: 2, borderRadius: "50%" }} />
                <div style={{ ...common, left: 31, top: 31 - gap - 8, width: 2, height: 8 }} />
                <div style={{ ...common, left: 31, top: 33 + gap, width: 2, height: 8 }} />
                <div style={{ ...common, top: 31, left: 31 - gap - 8, width: 8, height: 2 }} />
                <div style={{ ...common, top: 31, left: 33 + gap, width: 8, height: 2 }} />
              </>
            );
          })()}
        </div>
      )}

      {/* Sleeping Dogs Live Melee / Gunfight Combo Counter */}
      {combatCombo && combatCombo.count >= 2 && combatCombo.until > Date.now() - 100000 && !mapView && (
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            right: 18,
            top: 112,
            zIndex: 35,
            pointerEvents: "none",
            padding: "5px 12px",
            borderRadius: 12,
            background: "linear-gradient(135deg, rgba(220,38,38,0.9), rgba(217,119,6,0.9))",
            color: "#fef08a",
            fontWeight: 900,
            fontSize: 15,
            border: "1px solid rgba(254,240,138,0.65)",
            boxShadow: "0 4px 16px rgba(220,38,38,0.45)",
          }}
        >
          🔥 {combatCombo.count}x {combatCombo.count >= 8 ? "湾区战神！" : combatCombo.count >= 5 ? "无双连斩！" : "连击！"}
        </div>
      )}

      {hitMarker && (
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            left: "50%",
            top: "47%",
            transform: "translate(-50%, -50%)",
            zIndex: 36,
            pointerEvents: "none",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 4,
          }}
        >
          <div style={{
            fontSize: hitMarker.killed ? 28 : 22,
            fontWeight: 900,
            lineHeight: 1,
            color: hitMarker.killed ? "#ff2e4c" : "#ffffff",
            textShadow: hitMarker.killed
              ? "0 0 14px rgba(255,46,76,0.95), 0 2px 4px rgba(0,0,0,0.85)"
              : "0 0 8px rgba(255,220,110,0.9), 0 2px 4px rgba(0,0,0,0.85)",
          }}>
            ✕
          </div>
          <div style={{
            fontSize: hitMarker.killed ? 15 : 13,
            fontWeight: 800,
            padding: "2px 8px",
            borderRadius: 999,
            background: hitMarker.killed ? "rgba(185, 28, 28, 0.88)" : "rgba(15, 23, 42, 0.78)",
            color: hitMarker.killed ? "#fef08a" : "#ffffff",
            border: `1px solid ${hitMarker.killed ? "rgba(254,240,138,0.8)" : "rgba(255,255,255,0.35)"}`,
            letterSpacing: "0.02em",
          }}>
            {hitMarker.label}
          </div>
        </div>
      )}

      {(bleedFlash > 0 || playerHp <= 35) && !wastedState && (
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 35,
            pointerEvents: "none",
            boxShadow: `inset 0 0 ${bleedFlash > 0 ? 110 : 75}px rgba(195, 18, 28, ${bleedFlash > 0 ? 0.68 : 0.36})`,
            transition: "box-shadow 0.25s ease-out",
          }}
        />
      )}

      {aiming && !hud.driving && !wastedState && (
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            left: "50%",
            top: "50%",
            transform: "translate(-50%, -50%)",
            zIndex: 36,
            pointerEvents: "none",
            width: 26,
            height: 26,
            borderRadius: "50%",
            border: "2px solid rgba(255, 255, 255, 0.9)",
            boxShadow: "0 0 8px rgba(0, 0, 0, 0.65)",
            display: "grid",
            placeItems: "center",
          }}
        >
          <span style={{ width: 4, height: 4, borderRadius: "50%", background: "#ff3b30" }} />
        </div>
      )}

      {wastedState && (
        <div
          role="alertdialog"
          aria-label="重伤昏迷"
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 95,
            display: "grid",
            placeItems: "center",
            background: "radial-gradient(circle, rgba(60, 8, 12, 0.72), rgba(10, 6, 8, 0.92))",
            backdropFilter: "grayscale(0.75) blur(3px)",
            color: "white",
            textAlign: "center",
          }}
        >
          <div style={{ padding: 24, maxWidth: 420 }}>
            <div style={{ fontSize: 44, fontWeight: 950, letterSpacing: 6, color: "#ff3b30", textShadow: "0 4px 24px rgba(255, 59, 48, 0.55)" }}>
              重伤昏迷
            </div>
            <div style={{ fontSize: 13, opacity: 0.85, marginTop: 8 }}>
              WASTED · 急救车正送往【{wastedState.hospital}】
            </div>
            <div style={{ fontSize: 15, fontWeight: 800, marginTop: 12, color: "#ffd166" }}>
              {wastedState.countdown} 秒后满血复活
            </div>
            <button
              type="button"
              onClick={() => respawnAtHospitalRef.current()}
              style={{
                ...btnStyle,
                marginTop: 16,
                padding: "9px 20px",
                background: "#e94228",
                color: "white",
                borderColor: "transparent",
                fontWeight: 900,
              }}
            >
              🏥 立即出院复活
            </button>
          </div>
        </div>
      )}

      {hud.card && hud.card.title !== dismissedCardTitle && !placeSpot && !citySpot && (
        <div className="pointer-events-auto absolute z-30" style={{ left: 148, right: 16, bottom: 90, maxWidth: 440, marginLeft: "auto", background: "color-mix(in srgb, var(--surface) 94%, transparent)", border: "1px solid var(--line)", borderRadius: 20, boxShadow: "0 10px 30px rgba(0,0,0,.22)", padding: "10px 12px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ width: 40, height: 40, display: "grid", placeItems: "center", borderRadius: 12, background: "var(--surface2)", fontSize: 22, flexShrink: 0 }}>{hud.card.emoji}</span>
            <span style={{ minWidth: 0, flex: 1 }}>
              <span style={{ display: "block", fontWeight: 900, fontSize: 15, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{hud.card.title}</span>
              <span style={{ display: "block", fontSize: 11, fontWeight: 700, color: "var(--dim)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{hud.card.sub}</span>
            </span>
            <button
              type="button"
              aria-label="关闭地点卡片"
              title="关闭"
              onClick={() => setDismissedCardTitle(hud.card?.title ?? null)}
              style={{ width: 28, height: 28, borderRadius: 999, border: "1px solid var(--line)", background: "var(--surface2)", color: "var(--dim)", fontWeight: 900, fontSize: 13, cursor: "pointer", display: "grid", placeItems: "center", flexShrink: 0 }}
            >✕</button>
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
        <div style={{ position: "absolute", top: hudCollapsed ? 14 : 168, left: "50%", transform: "translateX(-50%)", zIndex: 32, maxWidth: "min(420px, calc(100vw - 180px))", background: "var(--surface)", color: "var(--text)", border: "2px solid var(--border)", borderRadius: 14, boxShadow: "3px 3px 0 var(--border)", padding: "7px 14px", fontSize: 12.5, fontWeight: 800, pointerEvents: "none" }}>
          {hud.toast}
        </div>
      )}



      {placeSpot && (
        <Panel title={placeSpot.name} onClose={() => setPlaceSpot(null)}>
          <div style={{ fontSize: 13, lineHeight: 1.6, marginBottom: 10 }}>{placeSpot.blurb}</div>
          <Panorama360View spot={{ ...placeSpot, region: regionId }} liveHour={hourRef.current} />
          <button type="button" onClick={() => onVisitPlace(placeSpot)} style={btnStyle}>
            {placeSpot.action}{placeSpot.cost > 0 ? ` · ¥${placeSpot.cost}` : ""}
          </button>
          <MetroHops name={placeSpot.name} x={placeSpot.x} z={placeSpot.z} onHop={onMetroHop} />
        </Panel>
      )}

      {citySpot && (
        <Panel title={citySpot.name} onClose={() => setCitySpot(null)}>
          <div style={{ fontSize: 13, lineHeight: 1.6, marginBottom: 10 }}>{citySpot.blurb}</div>
          <Panorama360View spot={{ ...citySpot, region: regionId }} liveHour={hourRef.current} />
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <button type="button" onClick={() => onCityAction(citySpot, "visit")} style={btnStyle}>
              {citySpot.action}{citySpot.cost > 0 ? ` · ¥${citySpot.cost}` : ""}
            </button>
            {/欢乐谷|雪域雄鹰/.test(citySpot.name) && (
              <button type="button" style={btnStyle} onClick={() => {
                const booth = gameRef.current?.scenicAttractions?.getAttractionLocations().happyValleyTicketBooth;
                if (!booth) return;
                setCitySpot(null);
                setGuideMode("walk");
                locateMapPlace({ ...booth, name: "欢乐谷 · 雪域雄鹰登乘区", kind: "place" });
              }}>
                步行前往雪域雄鹰
              </button>
            )}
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
const _unusedTopActionRemoved = true;
void _unusedTopActionRemoved;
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

function World2Popup({ title, onClose, children, mobileUi = window.innerWidth < 640, width = 480 }: { title: string; onClose: () => void; children: ReactNode; mobileUi?: boolean; width?: number }) {
  return (
    <div style={{ position: "absolute", inset: 0, zIndex: 60, display: "flex", alignItems: mobileUi ? "flex-end" : "center", justifyContent: "center", padding: mobileUi ? "0 8px env(safe-area-inset-bottom)" : 16 }}>
      <button type="button" aria-label="关闭弹窗" onClick={onClose} style={{ position: "absolute", inset: 0, border: 0, background: "rgba(0,0,0,.56)", cursor: "default" }} />
      <section role="dialog" aria-modal="true" aria-label={title} style={{ position: "relative", display: "flex", flexDirection: "column", width: `min(${width}px, calc(100vw - 24px))`, maxHeight: mobileUi ? "min(82vh, 760px)" : "min(82vh, 820px)", minHeight: 110, padding: mobileUi ? 14 : 18, borderRadius: mobileUi ? "20px 20px 0 0" : 20, background: "rgba(250,247,240,.98)", color: "#1b1a18", border: "2px solid #302820", boxShadow: "0 18px 60px rgba(0,0,0,.42)" }}>
        <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, paddingBottom: 10, borderBottom: "1px solid #d9cdbb", flex: "0 0 auto" }}>
          <strong style={{ fontSize: 18, lineHeight: 1.25 }}>{title}</strong>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            style={{
              ...btnStyle,
              flex: "0 0 auto",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 34,
              height: 34,
              padding: 0,
              borderRadius: 99,
              fontSize: 16,
              lineHeight: 1,
              textAlign: "center",
            }}
          >✕</button>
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
  if (g.vehicle.driving) {
    // Bottom dock already exposes 🚗 (exit), 🤖 (L4 autopilot), ⚡ (boost), and 📣 (horn),
    // plus E key exits, so a persistent "开车中 / 下车" card is redundant and clutters the view.
    return null;
  }
  if (g.interiors.inside) {
    if (g.interiors.nearExit(playerPos)) {
      const home = g.interiors.current?.role === "home";
      return oneCard(home ? "🏠" : "🏢", g.interiors.current?.name ?? "室内", "你在里面", home ? "走出家门" : "走出大楼");
    }
    if (g.interiors.current?.role === "shop") {
      if (g.interiors.current.layout === "restaurant") return oneCard("🍲", g.interiors.current.name, "广式茶楼明档", "点一席烧鹅虾饺早茶 · ¥68");
      if (g.interiors.current.layout === "teahouse") return oneCard("🍵", g.interiors.current.name, "岭南非遗博古茶室", "冲泡凤凰单丛工夫茶 · ¥48");
      return oneCard("🍧", g.interiors.current.name, "店里", "打开小店");
    }
    if (g.interiors.current?.layout) {
      const lay = g.interiors.current.layout;
      if (lay === "hotel") return oneCard("🏨", g.interiors.current.name, "五星酒店礼宾台", "入住行政套房休整 · ¥188");
      if (lay === "cinema") return oneCard("🎬", g.interiors.current.name, "IMAX 巨幕影厅", "购票观赏港风大片 · ¥55");
      if (lay === "clinic") return oneCard("🩺", g.interiors.current.name, "三甲全科诊室", "全科理疗与急诊坐诊 · +¥160");
      if (lay === "classroom") return oneCard("🎓", g.interiors.current.name, "多媒体智慧教室", "研习科技公开课 · +¥90");
      if (lay === "baoanAirportT3") return oneCard("✈️", g.interiors.current.name, "T3 大飞鱼值机安检大厅", "过安检直接登机起飞 [E]");
      if (lay === "szNorthHsr") return oneCard("🚄", g.interiors.current.name, "深圳北站高铁出发大厅", "刷证过闸乘复兴号出发 [E]");
      if (lay === "metroHubHall") return oneCard("🚇", g.interiors.current.name, "超级地铁换乘站厅", "扫码过闸换乘湾区地铁 [E]");
      if (lay === "busTerminal") return oneCard("🚌", g.interiors.current.name, "跨城客运汽车总站", "检票乘跨城快巴出发 [E]");
      if (lay === "library") return oneCard("📚", g.interiors.current.name, "人文阅览区", "品读岭南典籍 · 心情 +22");
      if (lay === "mall") return oneCard("🛍️", g.interiors.current.name, "中心商业中庭", "潮牌购物与下午茶 · ¥88");
      if (lay === "officeLobby") return oneCard("🚁", g.interiors.current.name, "高速观光电梯厅", "乘电梯直达天台停机坪");
      if (lay === "gym") return oneCard("💪", g.interiors.current.name, "24H 铁馆力量与拳击区", "卧推与有氧燃脂训练 · ¥38");
      if (lay === "ktv") return oneCard("🎤", g.interiors.current.name, "霓虹 Livehouse & VIP 包厢", "点唱粤语金曲嗨局 · ¥98");
      if (lay === "dojo") return oneCard("🥋", g.interiors.current.name, "咏春木人桩与演武堂", "演武切磋并领受独门兵器 · +¥140");
      if (lay === "policeStation") return oneCard("🚔", g.interiors.current.name, "11 城联防刑侦情报大厅", "案情研判并领用战术警棍 · +¥220");
      if (lay === "courthouse") return oneCard("⚖️", g.interiors.current.name, "跨境商事高等审判庭", "出任市民陪审员参与庭审 · +¥260");
      if (lay === "apartment") return oneCard("🛋️", g.interiors.current.name, "精装全屋样板间（客餐厨卧）", "沉浸式体验全屋家居休整");
    }
    if (g.interiors.current?.role === "home") {
      const fixture = g.interiors.nearFixture(playerPos);
      if (fixture?.id === "window") return oneCard("🪟", "观景推开窗", g.interiors.current.name, g.interiors.windowOpen ? "合上观景窗" : "推开观景窗透气");
      if (fixture?.id === "kitchen") return oneCard("🍳", "厨房", g.interiors.current.name, "做饭");
      if (fixture?.id === "sofa") return oneCard("🛋", "客厅", g.interiors.current.name, g.home.owns("sofa") ? "在沙发上休息" : "打开装修");
      if (fixture?.id === "bed") return oneCard("🛏️", "卧室", g.interiors.current.name, g.home.owns("bed") ? "上床睡觉" : "打开装修");
    }
    return null;
  }
  const door = g.interiors.nearDoor(playerPos);
  if (door?.layout || door?.transit) return oneCard("🚪", door.name, "门口", "进去");
  const pet = g.pets?.nearest(playerPos, 2.1);
  if (pet) return oneCard("🐾", pet.name, `好感 ${pet.bond}/100`, "抚摸");
  const stall = g.market?.nearest(playerPos, 2.6);
  if (stall) return oneCard("🏮", stall.name, stall.item, `买${stall.item} · ¥${stall.price}`);
  const near = g.npcs.nearest(playerPos, 2.5);
  if (near) return oneCard(near.emoji, near.name, near.job, "聊天");
  const encounter = g.urbanLife?.nearestEncounter(playerPos, 9.5);
  if (encounter) {
    const rewardLabel = encounter.rewardMoney > 0 ? `${encounter.actionLabel} · +¥${encounter.rewardMoney}` : encounter.actionLabel;
    return oneCard("⚡", encounter.title, `${encounter.npcName}：${encounter.bubble}`, rewardLabel);
  }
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
    if (g.interiors.current?.role === "shop") {
      if (g.interiors.current.layout === "restaurant") return "E · 点一席广式烧鹅虾饺早茶 · ¥68";
      if (g.interiors.current.layout === "teahouse") return "E · 冲泡凤凰单丛工夫茶 · ¥48";
      return "E · 打开小店";
    }
    if (g.interiors.current?.layout) {
      const lay = g.interiors.current.layout;
      if (lay === "hotel") return "E · 入住五星行政套房休整 · ¥188";
      if (lay === "cinema") return "E · 购票观看 IMAX 巨幕大片 · ¥55";
      if (lay === "clinic") return "E · 全科理疗与急诊协助 · +¥160";
      if (lay === "classroom") return "E · 研习湾区公开课 · +¥90";
      if (lay === "szNorthHsr") return "E · 刷身份证过闸乘复兴号高铁出发";
      if (lay === "baoanAirportT3") return "E · T3 大飞鱼值机安检并逛免税店";
      if (lay === "metroHubHall") return "E · 扫码过闸换乘湾区地铁线网";
      if (lay === "busTerminal") return "E · 购买跨城快巴车票检票上车";
      if (lay === "library") return "E · 阅读岭南典籍 · 心情 +22";
      if (lay === "mall") return "E · 商场购物与下午茶 · ¥88";
      if (lay === "officeLobby") return "E · 乘高速电梯直达天台 H 停机坪";
      if (lay === "gym") return "E · 24H 铁馆卧推与拳击训练 · ¥38";
      if (lay === "ktv") return "E · 霓虹 KTV 包厢点唱粤语金曲 · ¥98";
      if (lay === "dojo") return "E · 演练咏春木人桩并切换独门兵器 · +¥140";
      if (lay === "policeStation") return "E · 11 城案情研判并领用战术警棍 · +¥220";
      if (lay === "courthouse") return "E · 担任跨境商事庭审陪审员 · +¥260";
      if (lay === "apartment") return "E · 体验精装全屋样板间并深度休整";
    }
    if (g.interiors.current?.role === "home") {
      const fixture = g.interiors.nearFixture(playerPos);
      if (fixture?.id === "window") return g.interiors.windowOpen ? "E · 合上观景窗" : "E · 推开观景窗透气";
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
  const encounter = g.urbanLife?.nearestEncounter(playerPos, 9.5);
  if (encounter) return `E · ${encounter.title} (${encounter.actionLabel})`;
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
