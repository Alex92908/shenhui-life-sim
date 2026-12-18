/**
 * Physical 3D Scenic World System (`#world2`):
 *
 * Replaces passive 2D checklist clicks with REAL 3D physical gameplay across all 46 GBA scenic spots:
 *  1. Exact 1:1 Real-World GBA GPS coordinates for every scenic spot across all 11 cities.
 *  2. Physical 3D Glowing Checkpoint Beacons (pulsing ground ring + light pillar + rotating PBR crystal)
 *     spawned directly in the 3D world; players physically walk (`WASD`) into each beacon (< 3.8m)
 *     to trigger golden particle bursts, SFX, character gestures, and step completion.
 *  3. Ground-level 3D Directional Guide Chevron pointing toward the next unvisited checkpoint.
 *  4. Flagship Walkable 3D Venue: Zhuhai Chimelong Whale Shark Underwater Acrylic Tunnel
 *     (curved translucent cyan glass arch + animated 9.5m 3D Whale Shark + 3 Manta Rays + 28 schooling fish).
 */
import * as THREE from "three";
import { latLonToEnu } from "../cityData";

const GBA_ORIGIN = { lat: 22.54875, lon: 113.9515 };

export function gbaLatLonToEnu(lat: number, lon: number): { x: number; z: number } {
  return enu(lat, lon);
}

function enu(lat: number, lon: number): { x: number; z: number } {
  const [x, z] = latLonToEnu(lat, lon, GBA_ORIGIN);
  return { x, z };
}

export interface ScenicSpotLocation {
  lat: number;
  lon: number;
  /** Optional relative offsets [dx, dz] (meters) for the 3 physical 3D walkable checkpoints. */
  checkpointOffsets?: readonly [readonly [number, number], readonly [number, number], readonly [number, number]];
}

/**
 * Real-world 1:1 GPS coordinates for all 46 GBA scenic spots in `ALL_GBA_SCENIC_SPOTS`.
 */
export const SCENIC_SPOT_GPS: Readonly<Record<string, ScenicSpotLocation>> = {
  // ======================== 深圳 (9) ========================
  sz_wutong_sunrise: { lat: 22.5762, lon: 114.2138 },
  sz_happy_valley: { lat: 22.546871, lon: 113.977943 },
  sz_bay_glory: { lat: 22.54632, lon: 113.87868 },
  sz_world_theater: {
    lat: 22.5370361, lon: 113.9693083,
    checkpointOffsets: [[0, 4.2], [-3.2, -1.2], [3.2, -1.2]],
  },
  sz_world_night_fireworks: { lat: 22.5370361, lon: 113.9693083 },
  sz_world_outdoor: {
    lat: 22.5370361, lon: 113.9693083,
    checkpointOffsets: [[0, 12], [-26, -18], [28, -22]],
  },
  sz_dameisha_swim: {
    lat: 22.5965, lon: 114.3076,
    checkpointOffsets: [[0, 6.0], [-7.5, -5.5], [7.5, -1.8]],
  },
  sz_xiaomeisha_beach: {
    lat: 22.6012, lon: 114.3248,
    checkpointOffsets: [[0, 6.0], [-7.5, -5.5], [7.5, -1.8]],
  },
  sz_yangmeikeng: {
    lat: 22.5488, lon: 114.5812,
    checkpointOffsets: [[0, 6.0], [-7.5, -5.5], [7.5, -1.8]],
  },
  sz_infinity_pool: {
    lat: 22.5178, lon: 113.9495,
    checkpointOffsets: [[0, 6.5], [-6.0, -3.0], [7.5, 4.5]],
  },
  sz_lianhuashan: { lat: 22.5535, lon: 114.0585 },
  sz_bay_fishing: { lat: 22.5210, lon: 113.9510 },
  sz_oct_east: { lat: 22.6258, lon: 114.2874 },
  sz_dapeng_fortress: { lat: 22.5966, lon: 114.5045, checkpointOffsets: [[0, 7.5], [-6.0, -2.0], [6.0, -2.0]] },
  sz_gankeng_town: { lat: 22.6512, lon: 114.1225, checkpointOffsets: [[0, 7.5], [-6.0, -2.0], [6.0, -2.0]] },
  sz_penguin_island: { lat: 22.5532, lon: 113.8615, checkpointOffsets: [[0, 8.5], [-6.5, -2.0], [6.5, -2.0]] },
  sz_dji_sky_city: { lat: 22.5786, lon: 113.9416, checkpointOffsets: [[0, 8.5], [-6.5, -2.0], [6.5, -2.0]] },
  sz_fairy_lake: { lat: 22.5785, lon: 114.1815, checkpointOffsets: [[0, 7.5], [-6.0, -2.0], [6.0, -2.0]] },
  sz_splendid_china: { lat: 22.5322, lon: 113.9875, checkpointOffsets: [[0, 7.5], [-6.0, -2.0], [6.0, -2.0]] },
  sz_pingan_cloud: { lat: 22.5333, lon: 114.0560 },
  sz_baoan_t3_spot: { lat: 22.6257, lon: 113.8122, checkpointOffsets: [[0, 7.5], [-6.0, -2.0], [6.0, -2.0]] },

  // ======================== 广州 (5) ========================
  gz_canton_drop: { lat: 23.1064, lon: 113.3245 },
  gz_canton_tower: { lat: 23.1064, lon: 113.3245 },
  gz_baiyun_mt: { lat: 23.1825, lon: 113.2980 },
  gz_pearl_cruise: { lat: 23.1128, lon: 113.3260 },
  gz_chimelong_coaster: { lat: 23.0055, lon: 113.3282 },
  gz_chimelong_safari: {
    lat: 22.9988, lon: 113.3206,
    checkpointOffsets: [[0, 9.0], [-7.5, -2.5], [7.5, -2.5]],
  },
  gz_chimelong_circus: {
    lat: 23.0012, lon: 113.3274,
    checkpointOffsets: [[0, 8.5], [-6.5, -2.0], [6.5, -2.0]],
  },
  gz_shamian_island: { lat: 23.1084, lon: 113.2412, checkpointOffsets: [[0, 7.5], [-6.0, -2.0], [6.0, -2.0]] },
  gz_yongqingfang: { lat: 23.1155, lon: 113.2377, checkpointOffsets: [[0, 7.5], [-6.0, -2.0], [6.0, -2.0]] },
  gz_chen_clan: { lat: 23.1258, lon: 113.2454, checkpointOffsets: [[0, 7.5], [-6.0, -2.0], [6.0, -2.0]] },
  gz_sunac_snow: { lat: 23.4088, lon: 113.2265, checkpointOffsets: [[0, 7.5], [-6.5, -2.5], [6.5, -2.5]] },
  gz_yuexiu_park: { lat: 23.1408, lon: 113.2652, checkpointOffsets: [[0, 7.5], [-6.0, -2.0], [6.0, -2.0]] },

  // ======================== 香港 (6) ========================
  hk_disneyland: {
    lat: 22.31253, lon: 114.04052,
    checkpointOffsets: [[0, 18], [14, -8], [-12, -14]],
  },
  hk_ngong_ping: { lat: 22.2540, lon: 113.9050 },
  hk_victoria_peak: { lat: 22.2711, lon: 114.1498 },
  hk_victoria_yacht: { lat: 22.2895, lon: 114.1655 },
  hk_ocean_park: { lat: 22.2467, lon: 114.1757 },
  hk_repulse_bay: { lat: 22.2363, lon: 114.1972 },
  hk_avenue_stars: { lat: 22.29338, lon: 114.1744, checkpointOffsets: [[0, 7.5], [-6.0, -2.0], [6.0, -2.0]] },
  hk_west_kowloon: { lat: 22.3016, lon: 114.1552, checkpointOffsets: [[0, 7.5], [-6.0, -2.0], [6.0, -2.0]] },
  hk_sky100: { lat: 22.3034, lon: 114.1602 },

  // ======================== 澳门 (6) ========================
  mo_bungee: { lat: 22.1797, lon: 113.5367 },
  mo_tower: { lat: 22.1797, lon: 113.5367 },
  mo_house_water: {
    lat: 22.1489, lon: 113.5668,
    checkpointOffsets: [[0, 8.5], [-6.5, -2.0], [6.5, -2.0]],
  },
  mo_venetian_gondola: { lat: 22.1482, lon: 113.5612 },
  mo_ruins_st_paul: {
    lat: 22.1973, lon: 113.5410,
    checkpointOffsets: [[0, 8.5], [-6.0, -2.0], [6.0, -2.0]],
  },
  mo_parisian_tower: { lat: 22.1422, lon: 113.5622, checkpointOffsets: [[0, 8.5], [-6.5, -2.0], [6.5, -2.0]] },
  mo_fisherman_wharf: { lat: 22.1950, lon: 113.5565, checkpointOffsets: [[0, 8.5], [-6.5, -2.0], [6.5, -2.0]] },
  mo_hac_sa: { lat: 22.1215, lon: 113.5718 },

  // ======================== 珠海 (9 — 完整横琴长隆度假区) ========================
  zh_chimelong: {
    lat: 22.1003, lon: 113.5393,
    checkpointOffsets: [[0, 9.5], [0, 0], [0, -9.5]],
  },
  zh_chimelong_parrot: { lat: 22.1012, lon: 113.5365 },
  zh_chimelong_penguin: {
    lat: 22.0997, lon: 113.5418,
    checkpointOffsets: [[0, 7.5], [-6.5, -2.5], [6.5, -2.5]],
  },
  zh_chimelong_beluga: {
    lat: 22.1005, lon: 113.5382,
    checkpointOffsets: [[0, 8.0], [-7.0, 0], [7.0, 0]],
  },
  zh_chimelong_spaceship: {
    lat: 22.0942, lon: 113.5328,
    checkpointOffsets: [[0, 8.5], [-6.0, -3.0], [6.0, -3.0]],
  },
  zh_chimelong_rapids: { lat: 22.1018, lon: 113.5418 },
  zh_chimelong_fireworks: { lat: 22.1003, lon: 113.5393 },
  zh_lovers_road: { lat: 22.2662, lon: 113.5835 },
  zh_dongao_boat: { lat: 22.0220, lon: 113.7080 },
  zh_riyuebei: { lat: 22.2804, lon: 113.5912, checkpointOffsets: [[0, 8.5], [-6.5, -2.0], [6.5, -2.0]] },
  zh_yuanming_new: { lat: 22.2442, lon: 113.5425, checkpointOffsets: [[0, 7.5], [-6.0, -2.0], [6.0, -2.0]] },
  zh_hzmb_bridge: { lat: 22.2835, lon: 113.7980, checkpointOffsets: [[0, 8.5], [-6.5, -2.0], [6.5, -2.0]] },

  // ======================== 佛山 (3) ========================
  fs_lingnan: {
    lat: 23.0298, lon: 113.1142,
    checkpointOffsets: [[0, 3.8], [-3.2, -1.0], [3.2, -1.0]],
  },
  fs_xiqiao_mt: { lat: 22.9275, lon: 112.9742 },
  fs_shunde_eye: { lat: 22.8152, lon: 113.2856 },
  fs_qiandeng_lake: { lat: 23.0475, lon: 113.1516 },
  fs_qinghui_garden: { lat: 22.8364, lon: 113.2555, checkpointOffsets: [[0, 7.5], [-6.0, -2.0], [6.0, -2.0]] },

  // ======================== 东莞 (3) ========================
  dg_songshan_boat: { lat: 22.9295, lon: 113.8902 },
  dg_yinping_mt: { lat: 22.9050, lon: 114.2210 },
  dg_songshan_fish: { lat: 22.9310, lon: 113.8885 },
  dg_humen_fort: { lat: 22.7932, lon: 113.6265, checkpointOffsets: [[0, 7.5], [-6.0, -2.0], [6.0, -2.0]] },
  dg_keyuan_garden: { lat: 23.0455, lon: 113.7438, checkpointOffsets: [[0, 7.5], [-6.0, -2.0], [6.0, -2.0]] },
  dg_guanyin_mt: { lat: 22.8935, lon: 114.1135 },

  // ======================== 中山 (3) ========================
  zs_sunwen: {
    lat: 22.5210, lon: 113.3755,
    checkpointOffsets: [[0, 3.8], [-3.0, -1.0], [3.0, -1.0]],
  },
  zs_wugui_mt: { lat: 22.4520, lon: 113.4380 },
  zs_qijiang_ferris: { lat: 22.5214, lon: 113.3728 },
  zs_sun_yatsen_home: { lat: 22.4442, lon: 113.5290, checkpointOffsets: [[0, 7.5], [-6.0, -2.0], [6.0, -2.0]] },
  zs_zhanyuan_garden: { lat: 22.4282, lon: 113.3085, checkpointOffsets: [[0, 7.5], [-6.0, -2.0], [6.0, -2.0]] },
  zs_shenzhong_link: { lat: 22.5592, lon: 113.7885, checkpointOffsets: [[0, 8.5], [-6.5, -2.0], [6.5, -2.0]] },

  // ======================== 惠州 (4) ========================
  hz_luofu_cable: { lat: 23.2668, lon: 114.0412 },
  hz_westlake: { lat: 23.0958, lon: 114.3958 },
  hz_luofu_mt: { lat: 23.2668, lon: 114.0412 },
  hz_xunliao_swim: { lat: 22.6485, lon: 114.7820 },
  hz_shuangyue_bay: { lat: 22.5872, lon: 114.8886 },
  hz_tanyue_howard: { lat: 22.5935, lon: 114.8724, checkpointOffsets: [[0, 6.5], [-6.0, -3.0], [7.5, 4.5]] },

  // ======================== 江门 (3) ========================
  jm_kaiping: {
    lat: 22.3690, lon: 112.5750,
    checkpointOffsets: [[0, 3.8], [-3.0, -1.0], [3.0, -1.0]],
  },
  jm_guifeng_mt: { lat: 22.5480, lon: 113.0285 },
  jm_chuandao_boat: { lat: 21.7420, lon: 112.7850 },
  jm_chikan_town: { lat: 22.3135, lon: 112.6168, checkpointOffsets: [[0, 7.5], [-6.0, -2.0], [6.0, -2.0]] },
  jm_gudou_hotspring: { lat: 22.2485, lon: 112.9765, checkpointOffsets: [[0, 6.5], [-6.0, -3.0], [7.5, 4.5]] },

  // ======================== 肇庆 (3) ========================
  zq_sevenstar: { lat: 23.0762, lon: 112.4665 },
  zq_dinghu_mt: { lat: 23.1682, lon: 112.5415 },
  zq_starlake_fish: { lat: 23.0745, lon: 112.4690 },
  zq_song_wall: { lat: 23.0488, lon: 112.4638, checkpointOffsets: [[0, 7.5], [-6.0, -2.0], [6.0, -2.0]] },
  zq_ziyungu: { lat: 23.0675, lon: 112.5642, checkpointOffsets: [[0, 7.5], [-6.0, -2.0], [6.0, -2.0]] },

  // ======================== 专业体育场馆与街道赛道 ========================
  sz_baoan_stadium: { lat: 22.5636, lon: 113.8810 }, // 深圳宝安体育中心（宝体 · 篮球馆/主足球场）
  sz_bay_sports: { lat: 22.5178, lon: 113.9498 }, // 深圳湾体育中心（春茧 · 羽毛球馆/乒乓球馆）
  mo_guia_road: { lat: 22.1828, lon: 113.5388 }, // 澳门西湾湖景大马路（东望洋格兰披治开阔海滨直道）
};

export function getScenicSpotEnu(spotId: string): { x: number; z: number } | null {
  const loc = SCENIC_SPOT_GPS[spotId];
  if (!loc) return null;
  return enu(loc.lat, loc.lon);
}

export interface PhysicalCheckpointState {
  stepId: string;
  label: string;
  worldX: number;
  worldZ: number;
  completed: boolean;
  distM: number;
}

export interface ScenicPhysicalWorldSystem {
  /** Activates 3 physical 3D checkpoints around `anchor` (outdoor plaza or indoor room). */
  activateCheckpoints(
    spotId: string,
    anchor: { x: number; y: number; z: number },
    steps: readonly { id: string; label: string }[],
    doneSteps: readonly string[],
    isIndoorRoom?: boolean,
  ): void;
  /** Activates or hides the walkable 3D Zhuhai Chimelong Whale Shark Underwater Acrylic Tunnel. */
  setWhaleSharkTunnelActive(active: boolean, center?: { x: number; y: number; z: number }): void;
  /** Activates or hides the walkable 3D Coastal Beach Boardwalk & BBQ Surf Pavilion (Black Sand / Dameisha / Repulse Bay / Xunliao). */
  setBeachBoardwalkActive(active: boolean, center?: { x: number; y: number; z: number }): void;
  /** Activates or hides the walkable 3D Glass Skywalk & Musical Fountain Plaza (Bay Glory / Macau Tower / Canton Tower / Peak). */
  setSkyDeckActive(active: boolean, center?: { x: number; y: number; z: number }): void;
  /** Activates or hides the walkable 3D Lingnan Mountain Summit Prayer Pavilion & Bronze Blessing Bell. */
  setMountainSummitActive(active: boolean, center?: { x: number; y: number; z: number }): void;
  /** Activates or hides the walkable 3D Lingnan Cultural Stage & Red Lantern Arcade Plaza. */
  setHeritagePlazaActive(active: boolean, center?: { x: number; y: number; z: number }): void;
  /** Activates or hides the 3D Marine Buoy Slalom Course (floating glowing buoy gates for yachts/speedboats). */
  setMarineBuoyCourseActive(active: boolean, center?: { x: number; y: number; z: number }): void;
  /** Activates or hides the walkable 3D Polar Penguin Ice Habitat (Zhuhai Chimelong Penguin Pavilion). */
  setPenguinHabitatActive(active: boolean, center?: { x: number; y: number; z: number }): void;
  /** Activates or hides the walkable 3D Beluga / Orca Underwater Ballet Pool with rising bubble rings. */
  setBelugaShowActive(active: boolean, center?: { x: number; y: number; z: number }): void;
  /** Activates or hides the walkable 3D Chimelong Spaceship Deep-Sea Submarine Panoramic Deck. */
  setSpaceshipSubActive(active: boolean, center?: { x: number; y: number; z: number }): void;
  /** Activates or hides the walkable 3D Macau House of Dancing Water circular hydraulic fountain arena. */
  setWaterDanceStageActive(active: boolean, center?: { x: number; y: number; z: number }): void;
  /** Activates or hides the walkable 3D Foshan Lingnan High-Pole Lion Dance (梅花桩醒狮) arena. */
  setLionDanceArenaActive(active: boolean, center?: { x: number; y: number; z: number }): void;
  /** Activates or hides the walkable 3D Guangzhou Chimelong Safari Savanna with animated 3D Giraffes. */
  setSafariParkActive(active: boolean, center?: { x: number; y: number; z: number }): void;
  /** Activates or hides the walkable 3D Guangzhou Chimelong International Circus Ring & Flaming Hoop. */
  setCircusArenaActive(active: boolean, center?: { x: number; y: number; z: number }): void;
  /** Activates or hides the walkable 3D Luxury Infinity Swimming Pool with 25m lanes, dive blocks & poolside sun loungers. */
  setSwimmingPoolActive(active: boolean, center?: { x: number; y: number; z: number }): void;
  /** Marks a specific step checkpoint completed (e.g., when completed via a physical ride milestone). */
  markStepCompleted(stepId: string): void;
  /** Launches 5 glowing golden 3D sky lanterns floating upward when a scenic spot is completed. */
  launchCompletionLanterns(origin: { x: number; y: number; z: number }): void;
  /** Clears all active checkpoints and hides the tunnel. */
  clear(): void;
  /**
   * Advances animations (pulsing beacons, particle bursts, Whale Shark & fish swimming)
   * and checks if the player physically walked into an uncompleted 3D checkpoint (< 3.8m).
   */
  update(
    dt: number,
    playerPos: { x: number; y: number; z: number },
  ): {
    triggeredStepId?: string;
    checkpoints: PhysicalCheckpointState[];
  };
  dispose(): void;
}

interface BeaconSlot {
  stepId: string;
  label: string;
  completed: boolean;
  group: THREE.Group;
  ring: THREE.Mesh;
  pillar: THREE.Mesh;
  crystal: THREE.Mesh;
}

interface BurstParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
}

export function createScenicPhysicalWorldSystem(
  scene: THREE.Scene,
  groundHeightAt: (x: number, z: number) => number,
): ScenicPhysicalWorldSystem {
  const root = new THREE.Group();
  root.name = "world2-scenic-physical-world";
  scene.add(root);

  // ---------------------------------------------------------------------------
  // 1. 3D Physical Checkpoint Beacons (3 reusable slots, zero allocation per frame)
  // ---------------------------------------------------------------------------
  const beaconsRoot = new THREE.Group();
  beaconsRoot.visible = false;
  root.add(beaconsRoot);

  const ringGeo = new THREE.RingGeometry(1.15, 1.58, 36);
  ringGeo.rotateX(-Math.PI / 2);
  const pillarGeo = new THREE.CylinderGeometry(0.95, 1.25, 6.2, 24, 1, true);
  const crystalGeo = new THREE.OctahedronGeometry(0.46, 0);

  const beacons: BeaconSlot[] = [];
  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group();
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.08;

    const pillarMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const pillar = new THREE.Mesh(pillarGeo, pillarMat);
    pillar.position.y = 3.1;

    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.9,
      metalness: 0.55,
      roughness: 0.2,
    });
    const crystal = new THREE.Mesh(crystalGeo, crystalMat);
    crystal.position.y = 2.35;

    g.add(ring, pillar, crystal);
    beaconsRoot.add(g);
    beacons.push({
      stepId: `s${i + 1}`,
      label: "",
      completed: false,
      group: g,
      ring,
      pillar,
      crystal,
    });
  }

  // 3D Ground-level Guide Chevron pointing to the nearest uncompleted beacon
  const guideChevron = new THREE.Mesh(
    new THREE.ConeGeometry(0.28, 0.72, 4),
    new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.85,
      roughness: 0.25,
    }),
  );
  guideChevron.rotation.x = Math.PI / 2;
  guideChevron.visible = false;
  root.add(guideChevron);

  // Golden particle burst pool for physical checkpoint trigger feedback
  const burstParticles: BurstParticle[] = [];
  const sparkGeo = new THREE.OctahedronGeometry(0.14, 0);
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.95 });

  // Floating 3D Sky Lanterns launched upon completing all 3 steps of any scenic spot
  interface SkyLantern {
    mesh: THREE.Mesh;
    vx: number;
    vz: number;
    vy: number;
    phase: number;
    life: number;
  }
  const skyLanterns: SkyLantern[] = [];
  const lanternGeo = new THREE.CylinderGeometry(0.32, 0.22, 0.56, 10);
  const lanternMat = new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.92 });

  function spawnBurst(x: number, y: number, z: number): void {
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(sparkGeo, sparkMat.clone());
      m.position.set(x, y + 1.2, z);
      const ang = (i / 16) * Math.PI * 2;
      const spd = 2.2 + Math.random() * 2.6;
      root.add(m);
      burstParticles.push({
        mesh: m,
        vel: new THREE.Vector3(Math.cos(ang) * spd, 2.8 + Math.random() * 2.4, Math.sin(ang) * spd),
        life: 0.95,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 2. Flagship Walkable 3D Venue: Zhuhai Chimelong Whale Shark Underwater Tunnel
  // ---------------------------------------------------------------------------
  const tunnelGroup = new THREE.Group();
  tunnelGroup.name = "zhuhai-chimelong-whale-shark-tunnel";
  tunnelGroup.visible = false;
  root.add(tunnelGroup);

  // Walkable dark slate floor + glowing underwater caustic side strips (26m long x 6.4m wide)
  const floorMesh = new THREE.Mesh(
    new THREE.BoxGeometry(6.8, 0.22, 26),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.42, metalness: 0.25 }),
  );
  floorMesh.position.set(0, -0.11, 0);
  tunnelGroup.add(floorMesh);

  const walkwayStripMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55 });
  for (const sx of [-2.4, 2.4]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 25.4), walkwayStripMat);
    strip.position.set(sx, 0.02, 0);
    tunnelGroup.add(strip);
  }

  // Translucent curved acrylic tunnel arch (26m long, radius 4.4m)
  const acrylicArchGeo = new THREE.CylinderGeometry(4.4, 4.4, 26, 32, 1, true, 0, Math.PI);
  acrylicArchGeo.rotateZ(Math.PI / 2);
  acrylicArchGeo.rotateY(Math.PI / 2);
  const acrylicMat = new THREE.MeshPhysicalMaterial({
    color: 0x0284c7,
    emissive: 0x0369a1,
    emissiveIntensity: 0.28,
    roughness: 0.08,
    metalness: 0.05,
    transmission: 0.52,
    transparent: true,
    opacity: 0.48,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const acrylicArch = new THREE.Mesh(acrylicArchGeo, acrylicMat);
  acrylicArch.position.set(0, 0.1, 0);
  tunnelGroup.add(acrylicArch);

  // Outer deep-sea water enclosure shell (radius 10.5m) for immersive blue ocean depth
  const oceanShellGeo = new THREE.CylinderGeometry(10.5, 10.5, 30, 28, 1, true, 0, Math.PI);
  oceanShellGeo.rotateZ(Math.PI / 2);
  oceanShellGeo.rotateY(Math.PI / 2);
  const oceanShellMat = new THREE.MeshBasicMaterial({
    color: 0x0c4a6e,
    transparent: true,
    opacity: 0.55,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const oceanShell = new THREE.Mesh(oceanShellGeo, oceanShellMat);
  oceanShell.position.set(0, -0.4, 0);
  tunnelGroup.add(oceanShell);

  // Stainless steel structural ribs along the acrylic tunnel (9 arches)
  const ribMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.78, roughness: 0.25 });
  const archRibGeo = new THREE.TorusGeometry(4.42, 0.11, 10, 28, Math.PI);
  for (let i = 0; i < 9; i++) {
    const rib = new THREE.Mesh(archRibGeo, ribMat);
    rib.position.set(0, 0.1, -12 + i * 3.0);
    tunnelGroup.add(rib);
  }

  // Animated 9.5m 3D Whale Shark (smooth parametric body + fins + tail)
  const whaleShark = new THREE.Group();
  const sharkBodyMat = new THREE.MeshStandardMaterial({
    color: 0x1e3a5f,
    roughness: 0.35,
    metalness: 0.18,
    emissive: 0x0c4a6e,
    emissiveIntensity: 0.22,
  });
  const sharkBellyMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45 });
  const sharkBody = new THREE.Mesh(new THREE.SphereGeometry(1.15, 24, 18), sharkBodyMat);
  sharkBody.scale.set(1.05, 0.72, 3.6);
  const sharkBelly = new THREE.Mesh(new THREE.SphereGeometry(1.02, 20, 14), sharkBellyMat);
  sharkBelly.scale.set(0.95, 0.45, 3.2);
  sharkBelly.position.y = -0.34;

  // Dorsal & pectoral fins
  const dorsalFin = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.45, 10), sharkBodyMat);
  dorsalFin.position.set(0, 0.95, -0.35);
  dorsalFin.rotation.x = -0.35;
  const leftFin = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 0.95), sharkBodyMat);
  leftFin.position.set(-1.55, -0.15, 0.75);
  leftFin.rotation.set(0, 0.35, -0.18);
  const rightFin = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 0.95), sharkBodyMat);
  rightFin.position.set(1.55, -0.15, 0.75);
  rightFin.rotation.set(0, -0.35, 0.18);

  // Articulated tail pivot for smooth swimming undulation
  const sharkTailPivot = new THREE.Group();
  sharkTailPivot.position.set(0, 0, -3.5);
  const tailUpper = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.2, 0.85), sharkBodyMat);
  tailUpper.position.set(0, 0.42, -0.75);
  tailUpper.rotation.x = -0.38;
  const tailLower = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.35, 0.65), sharkBodyMat);
  tailLower.position.set(0, -0.45, -0.58);
  tailLower.rotation.x = 0.42;
  sharkTailPivot.add(tailUpper, tailLower);

  // Signature white polka-dot markings along the whale shark's back
  const spotMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
  const spotGeo = new THREE.SphereGeometry(0.08, 8, 8);
  for (let i = 0; i < 18; i++) {
    const sp = new THREE.Mesh(spotGeo, spotMat);
    const row = (i % 3) - 1;
    const col = Math.floor(i / 3);
    sp.position.set(row * 0.45, 0.68 - Math.abs(row) * 0.12, 2.0 - col * 0.78);
    whaleShark.add(sp);
  }
  whaleShark.add(sharkBody, sharkBelly, dorsalFin, leftFin, rightFin, sharkTailPivot);
  tunnelGroup.add(whaleShark);

  // 3 Animated Manta Rays gliding above the acrylic dome
  const mantaRays: THREE.Group[] = [];
  const mantaMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3, metalness: 0.2 });
  for (let i = 0; i < 3; i++) {
    const manta = new THREE.Group();
    const wing = new THREE.Mesh(new THREE.OctahedronGeometry(0.9, 1), mantaMat);
    wing.scale.set(1.85, 0.14, 1.05);
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.05, 1.6, 6), mantaMat);
    tail.rotation.x = Math.PI / 2;
    tail.position.z = -1.35;
    manta.add(wing, tail);
    tunnelGroup.add(manta);
    mantaRays.push(manta);
  }

  // 28 Instanced Schooling Tropical Fish swirling outside the acrylic tunnel
  const FISH_COUNT = 28;
  const fishInst = new THREE.InstancedMesh(
    new THREE.ConeGeometry(0.16, 0.58, 8),
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xeab308,
      emissiveIntensity: 0.35,
      roughness: 0.25,
    }),
    FISH_COUNT,
  );
  fishInst.geometry.rotateX(Math.PI / 2);
  tunnelGroup.add(fishInst);
  const fishDummy = new THREE.Object3D();

  // Underwater cyan ambient accent light inside the tunnel
  const tunnelLight = new THREE.PointLight(0x38bdf8, 2.2, 28);
  tunnelLight.position.set(0, 4.2, 0);
  tunnelGroup.add(tunnelLight);

  // ---------------------------------------------------------------------------
  // 3. Flagship Walkable 3D Venue: Coastal Beach Boardwalk & Sunset BBQ Pavilion
  // ---------------------------------------------------------------------------
  const beachGroup = new THREE.Group();
  beachGroup.name = "gba-coastal-beach-boardwalk";
  beachGroup.visible = false;
  root.add(beachGroup);

  const deckMat = new THREE.MeshStandardMaterial({ color: 0x8d5b34, roughness: 0.72, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const deckMesh = new THREE.Mesh(new THREE.BoxGeometry(24, 0.08, 7.2), deckMat);
  deckMesh.position.set(0, 0.06, 2.2);
  beachGroup.add(deckMesh);

  // Golden sand beach apron + wide swimmable turquoise ocean strip
  const sandMesh = new THREE.Mesh(
    new THREE.BoxGeometry(36, 0.06, 12.0),
    new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
  );
  sandMesh.position.set(0, 0.04, -2.5);
  beachGroup.add(sandMesh);

  // Shimmering coastal wave strip along the seaside edge
  const waveMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    emissive: 0x0369a1,
    emissiveIntensity: 0.45,
    roughness: 0.14,
    metalness: 0.35,
    transparent: true,
    opacity: 0.84,
  });
  const waveStrip = new THREE.Mesh(new THREE.BoxGeometry(38, 0.10, 16.0), waveMat);
  waveStrip.position.set(0, 0.05, -12.5);
  beachGroup.add(waveStrip);

  // Luxury Resort Parasol & Teak Sun Lounger builders (shared by Beach Boardwalk & Infinity Pool)
  const teakMat = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.68, metalness: 0.05 });
  const stoneBaseMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85, metalness: 0.12 });
  const linenMat = new THREE.MeshStandardMaterial({ color: 0xf8f6f0, roughness: 0.82 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.32, metalness: 0.78 });
  const makeParasolTexture = (accentHex: string): THREE.CanvasTexture | null => {
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 256;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    const panels = 8;
    const pw = c.width / panels;
    for (let p = 0; p < panels; p++) {
      ctx.fillStyle = p % 2 === 0 ? accentHex : "#faf7f0";
      ctx.fillRect(p * pw, 0, pw + 1, c.height);
      ctx.strokeStyle = "rgba(15,23,42,0.18)";
      ctx.lineWidth = 2;
      ctx.strokeRect(p * pw, 0, pw, c.height);
    }
    // Decorative resort trim band near scalloped valance edge
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, c.height - 26, c.width, 10);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    return tex;
  };
  // Smooth domed resort umbrella profile (LatheGeometry with scalloped valance drop)
  const domePts = [
    new THREE.Vector2(0.0, 0.68),
    new THREE.Vector2(0.45, 0.64),
    new THREE.Vector2(1.05, 0.52),
    new THREE.Vector2(1.58, 0.34),
    new THREE.Vector2(1.96, 0.12),
    new THREE.Vector2(2.04, 0.0),
    new THREE.Vector2(2.02, -0.18), // hanging valance fringe
  ];
  const domeCanopyGeo = new THREE.LatheGeometry(domePts, 32);
  const createResortParasol = (accentHex: string, fallbackHex: number) => {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.40, 0.12, 20), stoneBaseMat);
    base.position.y = 0.06;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 2.75, 14), teakMat);
    pole.position.y = 1.42;
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), brassMat);
    finial.position.y = 3.16;
    const tex = makeParasolTexture(accentHex);
    const canopy = new THREE.Mesh(
      domeCanopyGeo,
      new THREE.MeshStandardMaterial({
        map: tex,
        color: tex ? 0xffffff : fallbackHex,
        roughness: 0.62,
        side: THREE.DoubleSide,
      }),
    );
    canopy.position.y = 2.46;
    // 8 underside wooden umbrella ribs radiating from brass runner hub
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.12, 12), brassMat);
    hub.position.y = 2.36;
    for (let r = 0; r < 8; r++) {
      const ang = (r * Math.PI * 2) / 8;
      const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.95, 6), teakMat);
      rib.position.set(Math.cos(ang) * 0.96, 2.58, Math.sin(ang) * 0.96);
      rib.rotation.z = Math.PI / 2 - 0.14;
      rib.rotation.y = -ang;
      g.add(rib);
    }
    g.add(base, pole, hub, canopy, finial);
    return { group: g, canopy };
  };
  const createResortSunLounger = (towelHex: number) => {
    const lounger = new THREE.Group();
    // Teak slatted frame + 4 tapered legs
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.08, 2.04), teakMat);
    frame.position.set(0, 0.30, 0);
    lounger.add(frame);
    for (const [lx, lz] of [[-0.36, -0.84], [0.36, -0.84], [-0.36, 0.84], [0.36, 0.84]] as const) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.022, 0.30, 10), teakMat);
      leg.position.set(lx, 0.15, lz);
      lounger.add(leg);
    }
    // Reclining teak backrest frame + brass support arms
    const backFrame = new THREE.Mesh(new THREE.BoxGeometry(0.80, 0.06, 0.78), teakMat);
    backFrame.position.set(0, 0.56, 0.82);
    backFrame.rotation.x = 0.62;
    for (const bx of [-0.34, 0.34]) {
      const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.42, 8), brassMat);
      brace.position.set(bx, 0.44, 0.92);
      brace.rotation.x = -0.45;
      lounger.add(brace);
    }
    // Plush tufted ivory linen mattress (seat + angled backrest cushion)
    const seatPad = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.09, 1.32), linenMat);
    seatPad.position.set(0, 0.38, -0.32);
    const backPad = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.09, 0.74), linenMat);
    backPad.position.set(0, 0.60, 0.78);
    backPad.rotation.x = 0.62;
    // Cylindrical resort neck bolster pillow
    const pillow = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.075, 0.46, 8, 12),
      new THREE.MeshStandardMaterial({ color: towelHex, roughness: 0.78 }),
    );
    pillow.rotation.z = Math.PI / 2;
    pillow.position.set(0, 0.72, 0.89);
    // Folded resort beach towel draped across foot of lounger
    const towel = new THREE.Mesh(
      new THREE.BoxGeometry(0.78, 0.035, 0.54),
      new THREE.MeshStandardMaterial({ color: towelHex, roughness: 0.88 }),
    );
    towel.position.set(0, 0.44, -0.58);
    // Small round teak cocktail side table + tropical drink glass
    const tableTop = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.035, 18), teakMat);
    tableTop.position.set(0.68, 0.44, 0.28);
    const tableLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.44, 10), teakMat);
    tableLeg.position.set(0.68, 0.22, 0.28);
    const glass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.035, 0.14, 12),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.12, transparent: true, opacity: 0.78 }),
    );
    glass.position.set(0.66, 0.53, 0.26);
    lounger.add(backFrame, seatPad, backPad, pillow, towel, tableTop, tableLeg, glass);
    return lounger;
  };

  // 3 Resort Beach Parasols + Teak Sunbathing Loungers + Glowing BBQ Embers
  const parasolHexStrings = ["#ea580c", "#0284c7", "#d97706"];
  const parasolColors = [0xea580c, 0x0284c7, 0xd97706];
  const towelColors = [0xf43f5e, 0x0ea5e9, 0xf59e0b];
  const parasols: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const px = -7.5 + i * 7.5;
    const { group: parasolG, canopy } = createResortParasol(parasolHexStrings[i]!, parasolColors[i]!);
    parasolG.position.set(px, 0.06, -1.8);
    beachGroup.add(parasolG);
    parasols.push(canopy);

    const lounger = createResortSunLounger(towelColors[i]!);
    lounger.position.set(px + 1.45, 0.06, -1.5);
    beachGroup.add(lounger);
  }
  // Glowing BBQ grill & ember core
  const bbqBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.65, 0.55, 0.95, 16),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.65, metalness: 0.4 }),
  );
  bbqBase.position.set(0, 0.62, 2.3);
  beachGroup.add(bbqBase);
  const bbqEmber = new THREE.Mesh(
    new THREE.SphereGeometry(0.36, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0xfb923c }),
  );
  bbqEmber.scale.set(1.2, 0.35, 1.2);
  bbqEmber.position.set(0, 1.12, 2.3);
  beachGroup.add(bbqEmber);

  // ---------------------------------------------------------------------------
  // 4. Flagship Walkable 3D Venue: Panoramic Glass Skywalk & Musical Fountain Plaza
  // ---------------------------------------------------------------------------
  const skyDeckGroup = new THREE.Group();
  skyDeckGroup.name = "gba-panoramic-glass-skydeck";
  skyDeckGroup.visible = false;
  root.add(skyDeckGroup);

  const glassDeckMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.32,
    roughness: 0.12,
    metalness: 0.28,
    transparent: true,
    opacity: 0.62,
  });
  const glassDeck = new THREE.Mesh(new THREE.BoxGeometry(22, 0.18, 12), glassDeckMat);
  glassDeck.position.set(0, 0.12, 0);
  skyDeckGroup.add(glassDeck);

  const railMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.78, roughness: 0.22 });
  for (const rz of [-5.8, 5.8]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(22, 0.08, 0.08), railMat);
    rail.position.set(0, 1.15, rz);
    skyDeckGroup.add(rail);
  }

  // 5 Animated rising musical fountain light jets
  const fountainJets: THREE.Mesh[] = [];
  const jetGeo = new THREE.CylinderGeometry(0.18, 0.34, 1.0, 12);
  const jetMat = new THREE.MeshBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.78,
  });
  for (let i = 0; i < 5; i++) {
    const jet = new THREE.Mesh(jetGeo, jetMat);
    jet.position.set(-8 + i * 4, 1.5, -4.4);
    skyDeckGroup.add(jet);
    fountainJets.push(jet);
  }

  // ---------------------------------------------------------------------------
  // 5. Flagship Walkable 3D Venue: Lingnan Mountain Summit Pavilion & Blessing Bell
  // ---------------------------------------------------------------------------
  const summitGroup = new THREE.Group();
  summitGroup.name = "gba-mountain-summit-pavilion";
  summitGroup.visible = false;
  root.add(summitGroup);

  const graniteMat = new THREE.MeshStandardMaterial({ color: 0xb8b5ae, roughness: 0.72 });
  const crimsonMat = new THREE.MeshStandardMaterial({ color: 0x9b1c1c, roughness: 0.45 });
  const tileGoldMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.35, metalness: 0.42 });
  const bronzeBellMat = new THREE.MeshStandardMaterial({
    color: 0xd4a346,
    emissive: 0x78350f,
    emissiveIntensity: 0.28,
    metalness: 0.78,
    roughness: 0.26,
  });

  const summitBase = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 8.8, 0.55, 8), graniteMat);
  summitBase.position.set(0, 0.275, 0);
  summitGroup.add(summitBase);

  // 6 crimson pavilion pillars + double-eave octagonal roof
  const pillarGeoS = new THREE.CylinderGeometry(0.22, 0.25, 4.4, 12);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const p = new THREE.Mesh(pillarGeoS, crimsonMat);
    p.position.set(Math.cos(a) * 5.2, 2.75, Math.sin(a) * 5.2);
    summitGroup.add(p);
  }
  const eaveLower = new THREE.Mesh(new THREE.ConeGeometry(7.2, 1.8, 8), tileGoldMat);
  eaveLower.position.set(0, 5.65, 0);
  summitGroup.add(eaveLower);
  const eaveUpper = new THREE.Mesh(new THREE.ConeGeometry(4.4, 1.5, 8), tileGoldMat);
  eaveUpper.position.set(0, 7.15, 0);
  summitGroup.add(eaveUpper);

  // Swinging golden bronze blessing bell suspended at center
  const bellPivot = new THREE.Group();
  bellPivot.position.set(0, 4.7, 0);
  const bellBody = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.78, 1.35, 16), bronzeBellMat);
  bellBody.position.y = -0.95;
  bellPivot.add(bellBody);
  summitGroup.add(bellPivot);

  // Floating summit sea-of-clouds ring
  const cloudRing = new THREE.Mesh(
    new THREE.TorusGeometry(11.5, 0.85, 8, 28),
    new THREE.MeshBasicMaterial({ color: 0xf1f5f9, transparent: true, opacity: 0.36 }),
  );
  cloudRing.rotation.x = Math.PI / 2;
  cloudRing.position.y = 0.65;
  summitGroup.add(cloudRing);

  // ---------------------------------------------------------------------------
  // 6. Flagship Walkable 3D Venue: Lingnan Cultural Stage & Red Lantern Arcade
  // ---------------------------------------------------------------------------
  const heritageGroup = new THREE.Group();
  heritageGroup.name = "gba-lingnan-heritage-plaza";
  heritageGroup.visible = false;
  root.add(heritageGroup);

  const stageFloor = new THREE.Mesh(new THREE.BoxGeometry(16, 0.45, 10), graniteMat);
  stageFloor.position.set(0, 0.225, 0);
  heritageGroup.add(stageFloor);
  const stageBack = new THREE.Mesh(new THREE.BoxGeometry(14, 4.6, 0.45), crimsonMat);
  stageBack.position.set(0, 2.75, -4.6);
  heritageGroup.add(stageBack);
  const stagePlaque = new THREE.Mesh(
    new THREE.BoxGeometry(6.4, 1.1, 0.18),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.65, metalness: 0.6, roughness: 0.25 }),
  );
  stagePlaque.position.set(0, 4.4, -4.28);
  heritageGroup.add(stagePlaque);

  // 6 Swaying Glowing Red Festive Lanterns across the arcade
  const heritageLanterns: THREE.Mesh[] = [];
  const redLanternGeo = new THREE.SphereGeometry(0.42, 12, 10);
  const redLanternMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  for (let i = 0; i < 6; i++) {
    const lx = -6.25 + i * 2.5;
    const lan = new THREE.Mesh(redLanternGeo, redLanternMat);
    lan.scale.set(1, 1.25, 1);
    lan.position.set(lx, 4.2, 4.2);
    heritageGroup.add(lan);
    heritageLanterns.push(lan);
  }

  // ---------------------------------------------------------------------------
  // 7. Flagship 3D Marine Buoy Slalom Course (Victoria Harbour / Dong'ao / Chuandao / Pearl River)
  // ---------------------------------------------------------------------------
  const marineGroup = new THREE.Group();
  marineGroup.name = "gba-marine-buoy-course";
  marineGroup.visible = false;
  root.add(marineGroup);

  const buoyBodyMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.35, metalness: 0.25 });
  const buoyBeaconMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const buoyGateRingMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
  });
  const marineBuoys: THREE.Group[] = [];
  const buoyOffsets: readonly [number, number][] = [[0, -32], [28, -72], [-22, -112]];
  for (let i = 0; i < 3; i++) {
    const [bx, bz] = buoyOffsets[i]!;
    const bg = new THREE.Group();
    bg.position.set(bx, 0, bz);
    // Twin floating orange navigation buoys flanking a 12m boat gate
    for (const side of [-6.2, 6.2]) {
      const floatCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.9, 1.4, 14), buoyBodyMat);
      floatCyl.position.set(side, 0.45, 0);
      bg.add(floatCyl);
      const topLight = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), buoyBeaconMat);
      topLight.position.set(side, 2.2, 0);
      bg.add(topLight);
    }
    const archRing = new THREE.Mesh(new THREE.TorusGeometry(6.2, 0.16, 10, 28, Math.PI), buoyGateRingMat);
    archRing.position.set(0, 0.6, 0);
    bg.add(archRing);
    marineGroup.add(bg);
    marineBuoys.push(bg);
  }

  // ---------------------------------------------------------------------------
  // 8. Zhuhai Chimelong Flagship 3D Venues: Penguin Habitat, Beluga Ballet Pool & Spaceship Sub
  // ---------------------------------------------------------------------------
  // 8a. Polar Penguin Ice Habitat (10 animated waddling Emperor Penguins + Aurora ribbon)
  const penguinGroup = new THREE.Group();
  penguinGroup.name = "zhuhai-chimelong-penguin-habitat";
  penguinGroup.visible = false;
  root.add(penguinGroup);

  const iceFloor = new THREE.Mesh(
    new THREE.CylinderGeometry(11.5, 12.2, 0.56, 28),
    new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.22, metalness: 0.12 }),
  );
  iceFloor.position.y = 0.28;
  const iceCurb = new THREE.Mesh(
    new THREE.TorusGeometry(11.7, 0.34, 10, 32),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.35 }),
  );
  iceCurb.rotation.x = Math.PI / 2;
  iceCurb.position.y = 0.52;
  const icePool = new THREE.Mesh(
    new THREE.CylinderGeometry(5.2, 5.2, 0.60, 24),
    new THREE.MeshStandardMaterial({ color: 0x0284c7, emissive: 0x0369a1, emissiveIntensity: 0.48, roughness: 0.10 }),
  );
  icePool.position.set(0, 0.30, -2.5);
  const auroraRibbon = new THREE.Mesh(
    new THREE.TorusGeometry(9.4, 0.48, 10, 36, Math.PI),
    new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.78 }),
  );
  auroraRibbon.position.set(0, 5.2, -3.0);
  const auroraRibbon2 = new THREE.Mesh(
    new THREE.TorusGeometry(8.2, 0.36, 10, 32, Math.PI),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72 }),
  );
  auroraRibbon2.position.set(0, 5.8, -3.4);
  penguinGroup.add(iceFloor, iceCurb, icePool, auroraRibbon, auroraRibbon2);

  const penguins: THREE.Group[] = [];
  const pengBlack = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45 });
  const pengWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });
  const pengBeak = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.4 });
  for (let i = 0; i < 10; i++) {
    const pg = new THREE.Group();
    const ang = (i / 10) * Math.PI * 2;
    const rad = 6.2 + (i % 3) * 1.1;
    pg.position.set(Math.cos(ang) * rad, 0.34, -2.5 + Math.sin(ang) * rad);
    pg.rotation.y = -ang;
    const pBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.46, 6, 10), pengBlack);
    pBody.position.y = 0.46;
    const pBelly = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.38, 6, 8), pengWhite);
    pBelly.position.set(0, 0.44, 0.08);
    const pHead = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), pengBlack);
    pHead.position.y = 0.88;
    const pBeak = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 6), pengBeak);
    pBeak.rotation.x = Math.PI / 2;
    pBeak.position.set(0, 0.86, 0.18);
    pg.add(pBody, pBelly, pHead, pBeak);
    penguinGroup.add(pg);
    penguins.push(pg);
  }

  // 8b. Beluga / Orca Stadium Ballet Pool (2 leaping whales + 6 rising 3D bubble rings)
  const belugaGroup = new THREE.Group();
  belugaGroup.name = "zhuhai-chimelong-beluga-pool";
  belugaGroup.visible = false;
  root.add(belugaGroup);

  const stagePool = new THREE.Mesh(
    new THREE.CylinderGeometry(9.6, 10.4, 0.74, 32),
    new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0284c7, emissiveIntensity: 0.62, roughness: 0.08 }),
  );
  stagePool.position.set(0, 0.37, -2.0);
  const poolRim = new THREE.Mesh(
    new THREE.TorusGeometry(9.75, 0.48, 12, 36),
    new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35, metalness: 0.15 }),
  );
  poolRim.rotation.x = Math.PI / 2;
  poolRim.position.set(0, 0.76, -2.0);
  belugaGroup.add(stagePool, poolRim);

  const belugas: THREE.Group[] = [];
  const belugaMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.16, metalness: 0.14 });
  const belugaEyeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1 });
  for (let i = 0; i < 2; i++) {
    const bg = new THREE.Group();
    const wBody = new THREE.Mesh(new THREE.SphereGeometry(0.78, 16, 12), belugaMat);
    wBody.scale.set(0.86, 0.76, 2.25);
    const wMelon = new THREE.Mesh(new THREE.SphereGeometry(0.54, 14, 10), belugaMat);
    wMelon.position.set(0, 0.14, 1.42);
    for (const side of [-1, 1]) {
      const fin = new THREE.Mesh(new THREE.SphereGeometry(0.36, 10, 8), belugaMat);
      fin.scale.set(1.45, 0.22, 0.72);
      fin.position.set(side * 0.72, -0.14, 0.42);
      fin.rotation.y = side * 0.45;
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), belugaEyeMat);
      eye.position.set(side * 0.42, 0.12, 1.52);
      bg.add(fin, eye);
    }
    const wTailL = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.95, 6), belugaMat);
    wTailL.rotation.set(Math.PI / 2, 0, 0.42);
    wTailL.position.set(-0.36, 0.02, -2.05);
    const wTailR = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.95, 6), belugaMat);
    wTailR.rotation.set(Math.PI / 2, 0, -0.42);
    wTailR.position.set(0.36, 0.02, -2.05);
    bg.add(wBody, wMelon, wTailL, wTailR);
    belugaGroup.add(bg);
    belugas.push(bg);
  }
  const bubbleRings: THREE.Mesh[] = [];
  const bubbleMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.85 });
  for (let i = 0; i < 6; i++) {
    const br = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.09, 10, 24), bubbleMat);
    br.rotation.x = Math.PI / 2;
    belugaGroup.add(br);
    bubbleRings.push(br);
  }

  // 8c. Chimelong Spaceship Deep-Sea Submarine Deck (glowing bioluminescent jellyfish & viewport)
  const subGroup = new THREE.Group();
  subGroup.name = "zhuhai-chimelong-spaceship-sub";
  subGroup.visible = false;
  root.add(subGroup);

  const subDeck = new THREE.Mesh(
    new THREE.BoxGeometry(16, 0.28, 12),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.65, roughness: 0.32 }),
  );
  subDeck.position.y = 0.14;
  const subViewport = new THREE.Mesh(
    new THREE.CylinderGeometry(7.2, 7.2, 5.4, 24, 1, true, -Math.PI * 0.4, Math.PI * 0.8),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0369a1, emissiveIntensity: 0.45, transparent: true, opacity: 0.38, side: THREE.DoubleSide }),
  );
  subViewport.position.set(0, 2.8, -1.5);
  subGroup.add(subDeck, subViewport);

  const jellies: THREE.Mesh[] = [];
  const jellyColors = [0xf472b6, 0x38bdf8, 0xc084fc, 0x34d399];
  for (let i = 0; i < 8; i++) {
    const jm = new THREE.Mesh(
      new THREE.SphereGeometry(0.55, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.65),
      new THREE.MeshBasicMaterial({ color: jellyColors[i % jellyColors.length]!, transparent: true, opacity: 0.82 }),
    );
    jm.position.set(-7 + i * 2.0, 2.2 + (i % 3) * 0.9, -7.8 - (i % 2) * 1.4);
    subGroup.add(jm);
    jellies.push(jm);
  }

  // ---------------------------------------------------------------------------
  // 9. Bespoke 3D Venues: House of Dancing Water, Foshan Lion Dance, Safari & Circus
  // ---------------------------------------------------------------------------
  // 9a. Macau House of Dancing Water (3D Circular Hydraulic Water Stage + 8 Fountain Jets + Aerial Rings)
  const waterDanceGroup = new THREE.Group();
  waterDanceGroup.name = "macau-house-of-dancing-water";
  waterDanceGroup.visible = false;
  root.add(waterDanceGroup);

  const wdPool = new THREE.Mesh(
    new THREE.CylinderGeometry(10.5, 10.8, 0.08, 32),
    new THREE.MeshStandardMaterial({ color: 0x0369a1, emissive: 0x0c4a6e, emissiveIntensity: 0.65, roughness: 0.08 }),
  );
  wdPool.position.set(0, 0.04, -2.0);
  const wdRim = new THREE.Mesh(
    new THREE.TorusGeometry(10.6, 0.24, 10, 36),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.65, roughness: 0.28 }),
  );
  wdRim.rotation.x = Math.PI / 2;
  wdRim.position.set(0, 0.22, -2.0);
  const wdCenterStage = new THREE.Group();
  wdCenterStage.position.set(0, 0.35, -2.0);
  const wdDeck = new THREE.Mesh(
    new THREE.CylinderGeometry(4.2, 4.4, 0.36, 24),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, emissive: 0x38bdf8, emissiveIntensity: 0.35, metalness: 0.65, roughness: 0.25 }),
  );
  // Iconic rising pirate ship silhouette on hydraulic center stage
  const shipHull = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.85, 4.2),
    new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.65 }),
  );
  shipHull.position.set(0, 0.62, 0);
  const shipMast = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.11, 4.4, 8),
    new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.6 }),
  );
  shipMast.position.set(0, 2.8, 0);
  const shipSail = new THREE.Mesh(
    new THREE.PlaneGeometry(2.4, 2.2),
    new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xf59e0b, emissiveIntensity: 0.2, side: THREE.DoubleSide }),
  );
  shipSail.position.set(0, 3.2, 0.12);
  wdCenterStage.add(wdDeck, shipHull, shipMast, shipSail);
  const wdJets: THREE.Mesh[] = [];
  const wdJetMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.8 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const j = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.32, 1.0, 10), wdJetMat);
    j.position.set(Math.cos(a) * 6.8, 1.8, -2.0 + Math.sin(a) * 6.8);
    waterDanceGroup.add(j);
    wdJets.push(j);
  }
  const wdAerialHoop = new THREE.Mesh(
    new THREE.TorusGeometry(2.6, 0.14, 10, 28),
    new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
  );
  wdAerialHoop.position.set(0, 7.2, -2.0);
  waterDanceGroup.add(wdPool, wdRim, wdCenterStage, wdAerialHoop);

  // 9b. Foshan Lingnan High-Pole Lion Dance Arena (梅花桩 + Dynamic Southern Lion + Giant War Drum)
  const lionGroup = new THREE.Group();
  lionGroup.name = "foshan-lingnan-lion-dance";
  lionGroup.visible = false;
  root.add(lionGroup);

  const lionFloor = new THREE.Mesh(
    new THREE.CylinderGeometry(10.8, 11.1, 0.08, 28),
    new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.58 }),
  );
  lionFloor.position.set(0, 0.04, -1.5);
  const poleMatL = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.72, roughness: 0.25 });
  const poleHeights = [1.4, 1.9, 2.5, 3.0, 2.5, 1.9, 1.4];
  for (let i = 0; i < 7; i++) {
    const px = (i - 3) * 1.9;
    const ph = poleHeights[i]!;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.20, ph, 12), poleMatL);
    pole.position.set(px, 0.08 + ph * 0.5, -2.5);
    lionGroup.add(pole);
  }
  const lionHead = new THREE.Group();
  const lGold = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.45, roughness: 0.35 });
  const lRed = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 });
  const lFace = new THREE.Mesh(new THREE.SphereGeometry(0.68, 14, 10), lRed);
  const lMane = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.22, 8, 18), lGold);
  const lCape = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.55, 1.65), lGold);
  lCape.position.set(0, -0.15, -1.05);
  lionHead.add(lFace, lMane, lCape);
  lionHead.position.set(0, 3.8, -2.5);
  const warDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 1.15, 20), lRed);
  warDrum.rotation.z = Math.PI / 2;
  warDrum.position.set(-6.5, 1.0, 2.5);
  lionGroup.add(lionFloor, lionHead, warDrum);

  // 9c. Guangzhou Chimelong Safari Savanna (3 Animated Tall 3D Giraffes + Golden Savanna)
  const safariGroup = new THREE.Group();
  safariGroup.name = "guangzhou-chimelong-safari";
  safariGroup.visible = false;
  root.add(safariGroup);

  const savannaBase = new THREE.Mesh(
    new THREE.CylinderGeometry(12.5, 12.8, 0.08, 28),
    new THREE.MeshStandardMaterial({ color: 0xca8a04, roughness: 0.86 }),
  );
  savannaBase.position.set(0, 0.04, -2.0);
  safariGroup.add(savannaBase);
  const giraffes: THREE.Group[] = [];
  const girMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.62 });
  const giraffeSpotMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.7 });
  for (let i = 0; i < 3; i++) {
    const gg = new THREE.Group();
    const gx = (i - 1) * 5.2;
    gg.position.set(gx, 0.08, -3.5 + (i % 2) * 1.8);
    gg.rotation.y = (i - 1) * 0.4;
    const gBody = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.95, 1.9), girMat);
    gBody.position.y = 2.1;
    for (const lx of [-0.32, 0.32]) {
      for (const lz of [-0.65, 0.65]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 2.0, 8), girMat);
        leg.position.set(lx, 1.0, lz);
        gg.add(leg);
      }
    }
    const gNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 2.6, 10), girMat);
    gNeck.position.set(0, 3.6, 0.85);
    gNeck.rotation.x = 0.22;
    const gHead = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.34, 0.68), giraffeSpotMat);
    gHead.position.set(0, 4.95, 1.25);
    gg.add(gBody, gNeck, gHead);
    safariGroup.add(gg);
    giraffes.push(gg);
  }

  // 9d. Guangzhou Chimelong International Circus Ring (Big-Top Canopy + Flaming Stunt Hoop + Swinging Trapeze)
  const circusGroup = new THREE.Group();
  circusGroup.name = "guangzhou-chimelong-circus-ring";
  circusGroup.visible = false;
  root.add(circusGroup);

  const circusRing = new THREE.Mesh(
    new THREE.CylinderGeometry(10.6, 10.9, 0.08, 32),
    new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.5 }),
  );
  circusRing.position.set(0, 0.04, -2.0);
  const ringBorder = new THREE.Mesh(
    new THREE.TorusGeometry(10.5, 0.24, 10, 32),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.55, metalness: 0.7 }),
  );
  ringBorder.rotation.x = Math.PI / 2;
  ringBorder.position.set(0, 0.16, -2.0);
  // Open-sided festive red & gold Circus Big-Top Canopy overhead (zero sightline obstruction!)
  const bigTopRoof = new THREE.Mesh(
    new THREE.ConeGeometry(12.8, 4.6, 16, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.48, side: THREE.DoubleSide }),
  );
  bigTopRoof.position.set(0, 11.4, -2.0);
  const bigTopValance = new THREE.Mesh(
    new THREE.TorusGeometry(12.6, 0.28, 8, 32),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b, emissiveIntensity: 0.45, metalness: 0.6 }),
  );
  bigTopValance.rotation.x = Math.PI / 2;
  bigTopValance.position.set(0, 9.1, -2.0);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.20, 9.1, 8), poleMatL);
    mast.position.set(Math.cos(a) * 12.2, 4.55, -2.0 + Math.sin(a) * 12.2);
    circusGroup.add(mast);
  }
  const flamingHoop = new THREE.Mesh(
    new THREE.TorusGeometry(2.8, 0.22, 10, 28),
    new THREE.MeshBasicMaterial({ color: 0xf97316 }),
  );
  flamingHoop.position.set(0, 3.3, -2.0);
  const trapezeBar = new THREE.Group();
  trapezeBar.position.set(0, 9.0, -2.0);
  const tRod = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 8), poleMatL);
  tRod.rotation.z = Math.PI / 2;
  tRod.position.y = -3.6;
  const tGlow = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
  tGlow.position.y = -3.6;
  trapezeBar.add(tRod, tGlow);
  circusGroup.add(circusRing, ringBorder, bigTopRoof, bigTopValance, flamingHoop, trapezeBar);

  // 9e. Shenzhen Bay Sky Infinity Swimming Pool (25m Olympic Lanes + Dive Blocks + Poolside Sun Loungers)
  const poolGroup = new THREE.Group();
  poolGroup.name = "shenzhen-sky-infinity-pool";
  poolGroup.visible = false;
  root.add(poolGroup);

  const poolDeck = new THREE.Mesh(
    new THREE.BoxGeometry(26, 0.08, 18),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
  );
  poolDeck.position.set(0, 0.05, -1.0);
  const poolWater = new THREE.Mesh(
    new THREE.BoxGeometry(19.0, 0.12, 10.6),
    new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x0284c7,
      emissiveIntensity: 0.52,
      roughness: 0.08,
      metalness: 0.25,
      transparent: true,
      opacity: 0.88,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  poolWater.position.set(0, 0.08, -2.2);
  poolGroup.add(poolDeck, poolWater);

  // 3 Floating Olympic Lane-Divider Lines (red/white alternating floats)
  const laneRopeMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0xe11d48, emissiveIntensity: 0.35, roughness: 0.35 });
  const laneLines: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const lz = -5.0 + i * 2.8;
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 18.4, 8), laneRopeMat);
    rope.rotation.z = Math.PI / 2;
    rope.position.set(0, 0.16, lz);
    poolGroup.add(rope);
    laneLines.push(rope);
  }
  // 4 Starting Dive Blocks along the west end
  const blockMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.3, roughness: 0.3 });
  for (let i = 0; i < 4; i++) {
    const bz = -6.2 + i * 2.65;
    const block = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.58, 0.65), blockMat);
    block.position.set(-10.1, 0.33, bz);
    poolGroup.add(block);
  }
  // 4 Poolside Luxury Teak Sun Loungers + Scalloped Resort Parasols along south deck
  for (let i = 0; i < 4; i++) {
    const lx = -7.5 + i * 5.0;
    const lounger = createResortSunLounger(i % 2 === 0 ? 0x0ea5e9 : 0xf43f5e);
    lounger.position.set(lx, 0.08, 5.4);
    poolGroup.add(lounger);
    if (i % 2 === 0) {
      const { group: parasolG } = createResortParasol("#0f4c81", 0x0f4c81);
      parasolG.position.set(lx + 1.65, 0.08, 5.4);
      poolGroup.add(parasolG);
    }
  }

  let active = false;
  let marineMode = false;
  let elapsed = 0;

  return {
    activateCheckpoints(spotId, anchor, steps, doneSteps, isIndoorRoom = false) {
      const gps = SCENIC_SPOT_GPS[spotId];
      const defaultOffsets: readonly [readonly [number, number], readonly [number, number], readonly [number, number]] =
        marineMode
          ? [[0, -32], [28, -72], [-22, -112]]
          : isIndoorRoom
            ? [[0, 3.6], [-3.2, -0.8], [3.2, -0.8]]
            : [[0, 10], [-14, -8], [14, -10]];
      const offsets = marineMode ? defaultOffsets : (gps?.checkpointOffsets ?? defaultOffsets);

      for (let i = 0; i < 3; i++) {
        const slot = beacons[i]!;
        const step = steps[i];
        if (!step) {
          slot.group.visible = false;
          slot.completed = true;
          continue;
        }
        const [ox, oz] = offsets[i]!;
        const wx = anchor.x + ox;
        const wz = anchor.z + oz;
        const wy = isIndoorRoom ? anchor.y : groundHeightAt(wx, wz);
        slot.stepId = step.id;
        slot.label = step.label;
        slot.completed = doneSteps.includes(step.id);
        slot.group.position.set(wx, wy, wz);
        slot.group.visible = !slot.completed;
      }
      beaconsRoot.visible = true;
      active = true;
    },

    setWhaleSharkTunnelActive(show, center) {
      tunnelGroup.visible = show;
      if (show && center) {
        beachGroup.visible = false;
      poolGroup.visible = false;
        skyDeckGroup.visible = false;
        summitGroup.visible = false;
        heritageGroup.visible = false;
        tunnelGroup.position.set(center.x, center.y, center.z);
      }
    },

    setBeachBoardwalkActive(show, center) {
      beachGroup.visible = show;
      if (show && center) {
        tunnelGroup.visible = false;
        skyDeckGroup.visible = false;
        summitGroup.visible = false;
        heritageGroup.visible = false;
        beachGroup.position.set(center.x, center.y, center.z);
      }
    },

    setSkyDeckActive(show, center) {
      skyDeckGroup.visible = show;
      if (show && center) {
        tunnelGroup.visible = false;
        beachGroup.visible = false;
      poolGroup.visible = false;
        summitGroup.visible = false;
        heritageGroup.visible = false;
        skyDeckGroup.position.set(center.x, center.y, center.z);
      }
    },

    setMountainSummitActive(show, center) {
      summitGroup.visible = show;
      if (show && center) {
        tunnelGroup.visible = false;
        beachGroup.visible = false;
      poolGroup.visible = false;
        skyDeckGroup.visible = false;
        heritageGroup.visible = false;
        summitGroup.position.set(center.x, center.y, center.z);
      }
    },

    setHeritagePlazaActive(show, center) {
      heritageGroup.visible = show;
      if (show && center) {
        tunnelGroup.visible = false;
        beachGroup.visible = false;
      poolGroup.visible = false;
        skyDeckGroup.visible = false;
        summitGroup.visible = false;
        marineGroup.visible = false;
        marineMode = false;
        heritageGroup.position.set(center.x, center.y, center.z);
      }
    },

    setMarineBuoyCourseActive(show, center) {
      marineGroup.visible = show;
      marineMode = show;
      if (show && center) {
        tunnelGroup.visible = false;
        beachGroup.visible = false;
      poolGroup.visible = false;
        skyDeckGroup.visible = false;
        summitGroup.visible = false;
        heritageGroup.visible = false;
        penguinGroup.visible = false;
        belugaGroup.visible = false;
        subGroup.visible = false;
        marineGroup.position.set(center.x, center.y, center.z);
      }
    },

    setPenguinHabitatActive(show, center) {
      penguinGroup.visible = show;
      if (show && center) {
        tunnelGroup.visible = false;
        beachGroup.visible = false;
      poolGroup.visible = false;
        skyDeckGroup.visible = false;
        summitGroup.visible = false;
        heritageGroup.visible = false;
        marineGroup.visible = false;
        belugaGroup.visible = false;
        subGroup.visible = false;
        marineMode = false;
        penguinGroup.position.set(center.x, center.y, center.z);
      }
    },

    setBelugaShowActive(show, center) {
      belugaGroup.visible = show;
      if (show && center) {
        tunnelGroup.visible = false;
        beachGroup.visible = false;
      poolGroup.visible = false;
        skyDeckGroup.visible = false;
        summitGroup.visible = false;
        heritageGroup.visible = false;
        marineGroup.visible = false;
        penguinGroup.visible = false;
        subGroup.visible = false;
        marineMode = false;
        belugaGroup.position.set(center.x, center.y, center.z);
      }
    },

    setSpaceshipSubActive(show, center) {
      subGroup.visible = show;
      if (show && center) {
        tunnelGroup.visible = false;
        beachGroup.visible = false;
      poolGroup.visible = false;
        skyDeckGroup.visible = false;
        summitGroup.visible = false;
        heritageGroup.visible = false;
        marineGroup.visible = false;
        penguinGroup.visible = false;
        belugaGroup.visible = false;
        waterDanceGroup.visible = false;
        lionGroup.visible = false;
        safariGroup.visible = false;
        circusGroup.visible = false;
        marineMode = false;
        subGroup.position.set(center.x, center.y, center.z);
      }
    },

    setWaterDanceStageActive(show, center) {
      waterDanceGroup.visible = show;
      if (show && center) {
        tunnelGroup.visible = false;
        beachGroup.visible = false;
      poolGroup.visible = false;
        skyDeckGroup.visible = false;
        summitGroup.visible = false;
        heritageGroup.visible = false;
        marineGroup.visible = false;
        penguinGroup.visible = false;
        belugaGroup.visible = false;
        subGroup.visible = false;
        lionGroup.visible = false;
        safariGroup.visible = false;
        circusGroup.visible = false;
        marineMode = false;
        waterDanceGroup.position.set(center.x, center.y, center.z);
      }
    },

    setLionDanceArenaActive(show, center) {
      lionGroup.visible = show;
      if (show && center) {
        tunnelGroup.visible = false;
        beachGroup.visible = false;
      poolGroup.visible = false;
        skyDeckGroup.visible = false;
        summitGroup.visible = false;
        heritageGroup.visible = false;
        marineGroup.visible = false;
        penguinGroup.visible = false;
        belugaGroup.visible = false;
        subGroup.visible = false;
        waterDanceGroup.visible = false;
        safariGroup.visible = false;
        circusGroup.visible = false;
        marineMode = false;
        lionGroup.position.set(center.x, center.y, center.z);
      }
    },

    setSafariParkActive(show, center) {
      safariGroup.visible = show;
      if (show && center) {
        tunnelGroup.visible = false;
        beachGroup.visible = false;
      poolGroup.visible = false;
        skyDeckGroup.visible = false;
        summitGroup.visible = false;
        heritageGroup.visible = false;
        marineGroup.visible = false;
        penguinGroup.visible = false;
        belugaGroup.visible = false;
        subGroup.visible = false;
        waterDanceGroup.visible = false;
        lionGroup.visible = false;
        circusGroup.visible = false;
        marineMode = false;
        safariGroup.position.set(center.x, center.y, center.z);
      }
    },

    setCircusArenaActive(show, center) {
      circusGroup.visible = show;
      if (show && center) {
        tunnelGroup.visible = false;
        beachGroup.visible = false;
      poolGroup.visible = false;
        skyDeckGroup.visible = false;
        summitGroup.visible = false;
        heritageGroup.visible = false;
        marineGroup.visible = false;
        penguinGroup.visible = false;
        belugaGroup.visible = false;
        subGroup.visible = false;
        waterDanceGroup.visible = false;
        lionGroup.visible = false;
        safariGroup.visible = false;
        marineMode = false;
        circusGroup.position.set(center.x, center.y, center.z);
      }
    },

    setSwimmingPoolActive(show, center) {
      poolGroup.visible = show;
      if (show && center) {
        tunnelGroup.visible = false;
        beachGroup.visible = false;
        skyDeckGroup.visible = false;
        summitGroup.visible = false;
        heritageGroup.visible = false;
        marineGroup.visible = false;
        penguinGroup.visible = false;
        belugaGroup.visible = false;
        subGroup.visible = false;
        waterDanceGroup.visible = false;
        lionGroup.visible = false;
        safariGroup.visible = false;
        circusGroup.visible = false;
        marineMode = false;
        poolGroup.position.set(center.x, center.y, center.z);
      }
    },

    markStepCompleted(stepId) {
      for (const slot of beacons) {
        if (slot.stepId === stepId && !slot.completed) {
          slot.completed = true;
          slot.group.visible = false;
          spawnBurst(slot.group.position.x, slot.group.position.y, slot.group.position.z);
        }
      }
    },

    launchCompletionLanterns(origin) {
      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * Math.PI * 2;
        const m = new THREE.Mesh(lanternGeo, lanternMat.clone());
        m.position.set(
          origin.x + Math.cos(ang) * 2.2,
          origin.y + 1.6 + i * 0.25,
          origin.z + Math.sin(ang) * 2.2,
        );
        root.add(m);
        skyLanterns.push({
          mesh: m,
          vx: Math.cos(ang) * 0.45,
          vz: Math.sin(ang) * 0.45,
          vy: 1.85 + Math.random() * 0.65,
          phase: i * 1.3,
          life: 8.5,
        });
      }
      spawnBurst(origin.x, origin.y + 1.2, origin.z);
    },

    clear() {
      active = false;
      beaconsRoot.visible = false;
      guideChevron.visible = false;
      tunnelGroup.visible = false;
      beachGroup.visible = false;
      poolGroup.visible = false;
      skyDeckGroup.visible = false;
      summitGroup.visible = false;
      heritageGroup.visible = false;
      marineGroup.visible = false;
      penguinGroup.visible = false;
      belugaGroup.visible = false;
      subGroup.visible = false;
      waterDanceGroup.visible = false;
      lionGroup.visible = false;
      safariGroup.visible = false;
      circusGroup.visible = false;
      marineMode = false;
      for (const slot of beacons) {
        slot.completed = true;
        slot.group.visible = false;
      }
    },

    update(dt, playerPos) {
      elapsed += dt;

      // Update celebration burst particles
      for (let i = burstParticles.length - 1; i >= 0; i--) {
        const p = burstParticles[i]!;
        p.life -= dt;
        if (p.life <= 0) {
          root.remove(p.mesh);
          (p.mesh.material as THREE.Material).dispose();
          burstParticles.splice(i, 1);
          continue;
        }
        p.vel.y -= 5.8 * dt;
        p.mesh.position.addScaledVector(p.vel, dt);
        p.mesh.rotation.y += dt * 4.5;
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, p.life);
      }

      // Update floating 3D sky lanterns
      for (let i = skyLanterns.length - 1; i >= 0; i--) {
        const l = skyLanterns[i]!;
        l.life -= dt;
        if (l.life <= 0) {
          root.remove(l.mesh);
          (l.mesh.material as THREE.Material).dispose();
          skyLanterns.splice(i, 1);
          continue;
        }
        l.mesh.position.x += (l.vx + Math.sin(elapsed * 1.6 + l.phase) * 0.35) * dt;
        l.mesh.position.y += l.vy * dt;
        l.mesh.position.z += (l.vz + Math.cos(elapsed * 1.4 + l.phase) * 0.35) * dt;
        l.mesh.rotation.y += dt * 0.7;
        (l.mesh.material as THREE.MeshBasicMaterial).opacity = Math.min(0.92, l.life * 0.35);
      }

      // Animate Whale Shark Underwater Tunnel when visible
      if (tunnelGroup.visible) {
        // Figure-8 swimming path overhead above the 4.4m acrylic arch
        const wt = elapsed * 0.28;
        const wx = Math.sin(wt) * 3.8;
        const wz = Math.sin(wt * 0.5) * 9.5;
        const wy = 6.3 + Math.sin(wt * 1.4) * 0.65;
        const nextWx = Math.sin(wt + 0.05) * 3.8;
        const nextWz = Math.sin((wt + 0.05) * 0.5) * 9.5;
        whaleShark.position.set(wx, wy, wz);
        whaleShark.lookAt(
          tunnelGroup.position.x + nextWx,
          tunnelGroup.position.y + wy,
          tunnelGroup.position.z + nextWz,
        );
        sharkTailPivot.rotation.y = Math.sin(elapsed * 3.2) * 0.28;

        for (let i = 0; i < mantaRays.length; i++) {
          const m = mantaRays[i]!;
          const mt = elapsed * 0.42 + i * 2.1;
          const mx = Math.cos(mt) * (5.2 + i * 0.8);
          const mz = Math.sin(mt * 0.7) * 10.5;
          const my = 5.4 + Math.sin(mt * 1.6) * 0.9;
          m.position.set(mx, my, mz);
          m.rotation.y = Math.atan2(-Math.sin(mt), Math.cos(mt * 0.7));
          m.rotation.z = Math.sin(elapsed * 3.5 + i) * 0.16;
        }

        for (let i = 0; i < FISH_COUNT; i++) {
          const ft = elapsed * 0.9 + i * 0.45;
          const radius = 5.0 + (i % 4) * 0.75;
          const ang = ft + (i % 7) * 0.9;
          const fx = Math.cos(ang) * radius;
          const fy = 2.6 + Math.abs(Math.sin(ang * 0.5 + i)) * 3.8;
          const fz = -10 + ((i * 1.9 + elapsed * 1.8) % 20);
          fishDummy.position.set(fx, fy, fz);
          fishDummy.rotation.set(0, Math.atan2(-Math.sin(ang), 1.0), 0);
          fishDummy.scale.setScalar(0.85 + (i % 3) * 0.2);
          fishDummy.updateMatrix();
          fishInst.setMatrixAt(i, fishDummy.matrix);
        }
        fishInst.instanceMatrix.needsUpdate = true;
      }

      // Animate Coastal Beach Boardwalk waves, swaying parasols & glowing BBQ ember
      if (beachGroup.visible) {
        waveStrip.position.y = 0.05 + Math.sin(elapsed * 2.1) * 0.05;
        waveStrip.position.z = -12.5 + Math.cos(elapsed * 1.4) * 0.45;
        bbqEmber.scale.setScalar(0.92 + Math.sin(elapsed * 5.2) * 0.14);
        for (let i = 0; i < parasols.length; i++) {
          parasols[i]!.rotation.z = Math.sin(elapsed * 1.5 + i * 1.4) * 0.045;
        }
      }

      // Animate Luxury Infinity Swimming Pool shimmering surface & bobbing Olympic lane lines
      if (poolGroup.visible) {
        poolWater.position.y = 0.08 + Math.sin(elapsed * 2.4) * 0.025;
        for (let i = 0; i < laneLines.length; i++) {
          laneLines[i]!.position.y = 0.16 + Math.sin(elapsed * 2.8 + i * 0.9) * 0.03;
        }
      }

      // Animate Panoramic Glass Skywalk rising musical fountain light jets
      if (skyDeckGroup.visible) {
        for (let i = 0; i < fountainJets.length; i++) {
          const h = 2.2 + Math.abs(Math.sin(elapsed * 2.4 + i * 0.85)) * 4.4;
          const jet = fountainJets[i]!;
          jet.scale.set(1, h, 1);
          jet.position.y = h * 0.5 + 0.2;
        }
      }

      // Animate Mountain Summit Blessing Bell & floating sea-of-clouds ring
      if (summitGroup.visible) {
        bellPivot.rotation.z = Math.sin(elapsed * 1.8) * 0.14;
        cloudRing.rotation.z = elapsed * 0.12;
        cloudRing.position.y = 0.65 + Math.sin(elapsed * 0.9) * 0.16;
      }

      // Animate Lingnan Heritage Stage swaying red festive lanterns
      if (heritageGroup.visible) {
        for (let i = 0; i < heritageLanterns.length; i++) {
          const lan = heritageLanterns[i]!;
          lan.position.y = 4.2 + Math.sin(elapsed * 2.2 + i * 0.7) * 0.1;
          lan.rotation.z = Math.sin(elapsed * 1.9 + i * 0.9) * 0.12;
        }
      }

      // Animate 3D Marine Buoy Slalom Course gentle wave bobbing
      if (marineGroup.visible) {
        for (let i = 0; i < marineBuoys.length; i++) {
          const b = marineBuoys[i]!;
          b.position.y = Math.sin(elapsed * 2.0 + i * 1.3) * 0.24;
          b.rotation.z = Math.sin(elapsed * 1.4 + i) * 0.04;
        }
      }

      // Animate Zhuhai Chimelong Polar Penguins waddling + dual Aurora shimmer
      if (penguinGroup.visible) {
        auroraRibbon.rotation.z = Math.sin(elapsed * 0.5) * 0.14;
        auroraRibbon2.rotation.z = -Math.cos(elapsed * 0.42) * 0.12;
        for (let i = 0; i < penguins.length; i++) {
          const pg = penguins[i]!;
          pg.rotation.z = Math.sin(elapsed * 4.5 + i * 1.1) * 0.16;
          pg.position.y = 0.58 + Math.abs(Math.sin(elapsed * 4.5 + i * 1.1)) * 0.06;
        }
      }

      // Animate Beluga Whales leaping cleanly inside pool radius (never clipping rim) + rising cyan bubble rings
      if (belugaGroup.visible) {
        for (let i = 0; i < belugas.length; i++) {
          const bt = elapsed * 0.85 + i * Math.PI;
          const b = belugas[i]!;
          const rad = 3.5 + i * 1.1;
          b.position.set(Math.cos(bt) * rad, 0.92 + Math.max(0, Math.sin(bt * 2)) * 2.1, -2.0 + Math.sin(bt) * rad);
          b.rotation.y = -bt;
          b.rotation.x = -Math.cos(bt * 2) * 0.45;
        }
        for (let i = 0; i < bubbleRings.length; i++) {
          const bp = (elapsed * 0.45 + i / bubbleRings.length) % 1;
          const br = bubbleRings[i]!;
          br.position.set(Math.sin(i * 1.7) * 3.8, 0.5 + bp * 4.8, -2.0 + Math.cos(i * 1.7) * 3.8);
          br.scale.setScalar(0.6 + bp * 1.4);
        }
      }

      // Animate Spaceship Deep-Sea Bioluminescent Jellyfish drifting
      if (subGroup.visible) {
        for (let i = 0; i < jellies.length; i++) {
          const jm = jellies[i]!;
          jm.position.y = 2.4 + Math.sin(elapsed * 1.2 + i * 0.9) * 1.1;
          const pulse = 0.9 + Math.sin(elapsed * 3.0 + i) * 0.16;
          jm.scale.set(pulse, 1 / pulse, pulse);
        }
      }

      // Animate Macau House of Dancing Water hydraulic jets & spinning aerial hoop
      if (waterDanceGroup.visible) {
        wdCenterStage.position.y = 0.72 + Math.sin(elapsed * 0.8) * 0.35;
        wdAerialHoop.rotation.y = elapsed * 1.2;
        wdAerialHoop.position.y = 7.0 + Math.sin(elapsed * 1.6) * 0.6;
        for (let i = 0; i < wdJets.length; i++) {
          const h = 2.4 + Math.abs(Math.sin(elapsed * 2.6 + i * 0.75)) * 5.2;
          const j = wdJets[i]!;
          j.scale.set(1, h, 1);
          j.position.y = 0.72 + h * 0.5;
        }
      }

      // Animate Foshan Southern Lion hopping across the 7 plum-blossom poles
      if (lionGroup.visible) {
        const hopPhase = Math.sin(elapsed * 1.4);
        lionHead.position.x = hopPhase * 3.8;
        lionHead.position.y = 3.6 + Math.abs(Math.sin(elapsed * 4.2)) * 1.25;
        lionHead.rotation.z = Math.sin(elapsed * 5.5) * 0.18;
      }

      // Animate Guangzhou Chimelong Safari Giraffes gently nodding & grazing
      if (safariGroup.visible) {
        for (let i = 0; i < giraffes.length; i++) {
          const g = giraffes[i]!;
          g.rotation.x = Math.sin(elapsed * 0.9 + i * 1.8) * 0.06;
          g.rotation.y = (i - 1) * 0.4 + Math.sin(elapsed * 0.5 + i) * 0.18;
        }
      }

      // Animate Guangzhou Chimelong International Circus Flaming Hoop & Swinging Trapeze
      if (circusGroup.visible) {
        flamingHoop.scale.setScalar(0.96 + Math.sin(elapsed * 6.0) * 0.05);
        trapezeBar.rotation.x = Math.sin(elapsed * 2.2) * 0.58;
      }

      if (!active) {
        guideChevron.visible = false;
        return { checkpoints: [] };
      }

      let triggeredStepId: string | undefined;
      let nearestUncompleted: BeaconSlot | null = null;
      let nearestDist = Infinity;
      const checkpoints: PhysicalCheckpointState[] = [];

      for (let i = 0; i < beacons.length; i++) {
        const slot = beacons[i]!;
        const dx = slot.group.position.x - playerPos.x;
        const dz = slot.group.position.z - playerPos.z;
        const distM = Math.hypot(dx, dz);
        checkpoints.push({
          stepId: slot.stepId,
          label: slot.label,
          worldX: slot.group.position.x,
          worldZ: slot.group.position.z,
          completed: slot.completed,
          distM: Math.round(distM),
        });

        if (slot.completed) continue;

        // Animate active beacon
        const pulse = 1 + Math.sin(elapsed * 3.4 + i) * 0.12;
        slot.ring.scale.setScalar(pulse);
        slot.crystal.rotation.y = elapsed * 1.8 + i;
        slot.crystal.position.y = 2.25 + Math.sin(elapsed * 2.6 + i) * 0.24;

        if (distM < nearestDist) {
          nearestDist = distM;
          nearestUncompleted = slot;
        }

        // Physical proximity trigger! Walking into a beacon (< 3.8m) or piloting a boat through a marine gate (< 12.5m)
        const triggerDist = marineMode ? 12.5 : 3.8;
        if (distM < triggerDist && !triggeredStepId) {
          slot.completed = true;
          slot.group.visible = false;
          triggeredStepId = slot.stepId;
          spawnBurst(slot.group.position.x, slot.group.position.y, slot.group.position.z);
        }
      }

      // Position 3D directional chevron 2.1m in front of player pointing toward next checkpoint
      if (nearestUncompleted && nearestDist > 3.8 && nearestDist < 450) {
        const dx = nearestUncompleted.group.position.x - playerPos.x;
        const dz = nearestUncompleted.group.position.z - playerPos.z;
        const yaw = Math.atan2(dx, dz);
        guideChevron.visible = true;
        guideChevron.position.set(
          playerPos.x + Math.sin(yaw) * 2.1,
          playerPos.y + 0.55 + Math.sin(elapsed * 5.0) * 0.08,
          playerPos.z + Math.cos(yaw) * 2.1,
        );
        guideChevron.rotation.set(Math.PI / 2, 0, -yaw);
      } else {
        guideChevron.visible = false;
      }

      return { triggeredStepId, checkpoints };
    },

    dispose() {
      for (const p of burstParticles) {
        root.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
      }
      burstParticles.length = 0;
      for (const l of skyLanterns) {
        root.remove(l.mesh);
        (l.mesh.material as THREE.Material).dispose();
      }
      skyLanterns.length = 0;
      scene.remove(root);
    },
  };
}
