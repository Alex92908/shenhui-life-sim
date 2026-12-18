import * as THREE from "three";

export type StreetEncounterKind = "phone_snatch" | "typhoon_escort" | "bay_rescue" | "busker_jam";

export interface StreetEncounterSpec {
  id: StreetEncounterKind;
  title: string;
  desc: string;
  icon: string;
  rewardYuan: number;
  rewardMood: number;
  repGain: number;
  movingTarget: boolean;
  beaconColor: number;
}

export const GBA_STREET_ENCOUNTERS: readonly StreetEncounterSpec[] = [
  {
    id: "phone_snatch",
    title: "街头追贼 · 夺回被抢手机",
    desc: "前方路口有飞贼抢走市民手机逃窜！立即追上并在 6m 内按 [F] 擒获！",
    icon: "🏃‍♂️",
    rewardYuan: 420,
    rewardMood: 16,
    repGain: 25,
    movingTarget: true,
    beaconColor: 0xef4444,
  },
  {
    id: "typhoon_escort",
    title: "暴雨护送 · 救助受困老人",
    desc: "路边有未带伞的阿婆滞留风雨中，靠近按 [F] 撑伞护送至安全屋檐下！",
    icon: "☂️",
    rewardYuan: 280,
    rewardMood: 22,
    repGain: 30,
    movingTarget: false,
    beaconColor: 0x38bdf8,
  },
  {
    id: "bay_rescue",
    title: "海滨急援 · 救援遇险游客",
    desc: "岸边有游客滑入浅水区呼救，迅速赶到蓝色信标处按 [F] 抛投救生圈！",
    icon: "🛟",
    rewardYuan: 520,
    rewardMood: 24,
    repGain: 35,
    movingTarget: false,
    beaconColor: 0x06b6d4,
  },
  {
    id: "busker_jam",
    title: "街头奇遇 · 粤语弹唱合奏",
    desc: "独立音乐人正在路边弹唱《海阔天空》，靠近按 [F] 加入合奏收获打赏与粉丝！",
    icon: "🎸",
    rewardYuan: 320,
    rewardMood: 28,
    repGain: 18,
    movingTarget: false,
    beaconColor: 0xf59e0b,
  },
];

export interface StreetEncounterHudState {
  active: boolean;
  spec: StreetEncounterSpec | null;
  distanceM: number;
  timeLeftSec: number;
  completedCount: number;
  reputation: number;
}

export interface StreetEncounterSystem {
  readonly active: boolean;
  spawnEncounter(kind: StreetEncounterKind, playerPos: { x: number; y: number; z: number }, forwardYaw?: number): { toast: string };
  tryInteract(playerPos: { x: number; z: number }): { resolved: boolean; rewardYuan: number; rewardMood: number; toast: string };
  cancel(): void;
  update(dt: number, playerPos: { x: number; y: number; z: number }, groundYAt: (x: number, z: number) => number): { hud: StreetEncounterHudState; toast: string };
  getHudState(): StreetEncounterHudState;
  dispose(): void;
}

export function createStreetEncounterSystem(scene: THREE.Scene): StreetEncounterSystem {
  const root = new THREE.Group();
  root.name = "world2-street-encounters";
  root.visible = false;
  scene.add(root);

  const ringMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false });
  const beaconRing = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.55, 28), ringMat);
  beaconRing.rotation.x = -Math.PI / 2;
  beaconRing.position.y = 0.14;

  const beamMat = new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.48, side: THREE.DoubleSide, depthWrite: false });
  const beaconBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.72, 24, 12, 1, true), beamMat);
  beaconBeam.position.y = 12;

  const markerOrb = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.62, 0),
    new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
  );
  markerOrb.position.y = 2.8;
  root.add(beaconRing, beaconBeam, markerOrb);

  let active = false;
  let spec: StreetEncounterSpec | null = null;
  const targetPos = new THREE.Vector3();
  let fleeAngle = 0;
  let timeLeftSec = 0;
  let completedCount = 0;
  let reputation = 0;
  let elapsed = 0;

  const getHudState = (dist = 0): StreetEncounterHudState => ({
    active,
    spec,
    distanceM: Math.round(dist),
    timeLeftSec: Math.max(0, Math.ceil(timeLeftSec)),
    completedCount,
    reputation,
  });

  return {
    get active() {
      return active;
    },

    spawnEncounter(kind, playerPos, forwardYaw) {
      const found = GBA_STREET_ENCOUNTERS.find((e) => e.id === kind) ?? GBA_STREET_ENCOUNTERS[0]!;
      spec = found;
      active = true;
      timeLeftSec = 65;
      const dist = found.movingTarget ? 12 : 14;
      // Spawn straight ahead of the player's camera view so the glowing 3D beacon is immediately visible
      const dirX = forwardYaw !== undefined ? -Math.sin(forwardYaw) : Math.cos(0);
      const dirZ = forwardYaw !== undefined ? -Math.cos(forwardYaw) : Math.sin(0);
      targetPos.set(playerPos.x + dirX * dist, playerPos.y, playerPos.z + dirZ * dist);
      fleeAngle = Math.atan2(dirZ, dirX);
      ringMat.color.setHex(found.beaconColor);
      beamMat.color.setHex(found.beaconColor);
      root.position.copy(targetPos);
      root.visible = true;
      return { toast: `${found.icon} 街头奇遇触发：${found.title}！朝前方光柱方向赶去（距离约 ${dist}m）` };
    },

    tryInteract(playerPos) {
      if (!active || !spec) return { resolved: false, rewardYuan: 0, rewardMood: 0, toast: "" };
      const d = Math.hypot(targetPos.x - playerPos.x, targetPos.z - playerPos.z);
      if (d > 8.5) {
        return { resolved: false, rewardYuan: 0, rewardMood: 0, toast: `${spec.icon} 距离奇遇目标还有 ${Math.round(d)}m，再靠近些按 [F]！` };
      }
      const done = spec;
      active = false;
      spec = null;
      root.visible = false;
      completedCount += 1;
      reputation += done.repGain;
      return {
        resolved: true,
        rewardYuan: done.rewardYuan,
        rewardMood: done.rewardMood,
        toast: `✅ 奇遇完成「${done.title}」！获得奖金 +¥${done.rewardYuan}、心情 +${done.rewardMood}、湾区声望 +${done.repGain}`,
      };
    },

    cancel() {
      active = false;
      spec = null;
      root.visible = false;
    },

    update(dt, playerPos, groundYAt) {
      if (!active || !spec) {
        return { hud: getHudState(0), toast: "" };
      }
      const cdt = Math.min(0.05, Math.max(0.001, dt));
      elapsed += cdt;
      timeLeftSec -= cdt;

      // Moving target (e.g. phone snatcher) flees at a catchable jog (3.1 m/s)
      if (spec.movingTarget) {
        const awayX = targetPos.x - playerPos.x;
        const awayZ = targetPos.z - playerPos.z;
        const len = Math.hypot(awayX, awayZ) || 1;
        if (len < 36) {
          fleeAngle = Math.atan2(awayZ, awayX) + Math.sin(elapsed * 1.4) * 0.22;
          targetPos.x += Math.cos(fleeAngle) * 3.1 * cdt;
          targetPos.z += Math.sin(fleeAngle) * 3.1 * cdt;
        }
      }

      targetPos.y = groundYAt(targetPos.x, targetPos.z);
      root.position.copy(targetPos);
      markerOrb.rotation.y = elapsed * 2.4;
      markerOrb.position.y = 2.5 + Math.sin(elapsed * 3.5) * 0.32;
      const pulse = 1 + Math.sin(elapsed * 4.2) * 0.14;
      beaconRing.scale.set(pulse, pulse, 1);

      const d = Math.hypot(targetPos.x - playerPos.x, targetPos.z - playerPos.z);
      if (timeLeftSec <= 0) {
        const title = spec.title;
        active = false;
        spec = null;
        root.visible = false;
        return { hud: getHudState(0), toast: `⏱️ 街头奇遇「${title}」已超时结束。` };
      }
      return { hud: getHudState(d), toast: "" };
    },

    getHudState: () => getHudState(0),

    dispose() {
      scene.remove(root);
    },
  };
}

// ---------------------------------------------------------------------------
// 📸 Photography & GBA Influencer Vlog State + 🏋️ Gym / 🏥 Hospital State
// ---------------------------------------------------------------------------

export interface VlogPost {
  id: string;
  city: string;
  caption: string;
  score: number;
  likes: number;
  followersGain: number;
  adRevenue: number;
  thumbnailDataUrl: string;
  createdAt: string;
}

export interface VlogAndFitnessState {
  followers: number;
  totalAdRevenue: number;
  posts: VlogPost[];
  gymSessions: number;
  athleticLv: number;
  maxStaminaBonus: number;
  hospitalVisits: number;
}

const VLOG_STORAGE_KEY = "world2_vlog_fitness_v1";

export function defaultVlogAndFitnessState(): VlogAndFitnessState {
  return {
    followers: 120,
    totalAdRevenue: 0,
    posts: [],
    gymSessions: 0,
    athleticLv: 1,
    maxStaminaBonus: 0,
    hospitalVisits: 0,
  };
}

export function loadVlogAndFitnessState(): VlogAndFitnessState {
  try {
    const raw = localStorage.getItem(VLOG_STORAGE_KEY);
    if (!raw) return defaultVlogAndFitnessState();
    const parsed = JSON.parse(raw) as Partial<VlogAndFitnessState>;
    return {
      ...defaultVlogAndFitnessState(),
      ...parsed,
      posts: Array.isArray(parsed.posts) ? parsed.posts.slice(0, 8) : [],
    };
  } catch {
    return defaultVlogAndFitnessState();
  }
}

export function saveVlogAndFitnessState(state: VlogAndFitnessState): void {
  try {
    localStorage.setItem(VLOG_STORAGE_KEY, JSON.stringify({ ...state, posts: state.posts.slice(0, 6) }));
  } catch {
    // ignore quota errors
  }
}

export function captureAndPublishVlog(
  prev: VlogAndFitnessState,
  cityLabel: string,
  weatherLabel: string,
  hourLabel: string,
  canvas: HTMLCanvasElement | null,
): { next: VlogAndFitnessState; post: VlogPost; toast: string } {
  let thumb = "";
  if (canvas) {
    try {
      thumb = canvas.toDataURL("image/jpeg", 0.55);
    } catch {
      thumb = "";
    }
  }
  const score = Math.min(99, 78 + Math.floor(Math.random() * 21));
  const followersGain = Math.round(score * 3.8 + prev.athleticLv * 25);
  const likes = Math.round(followersGain * (1.8 + Math.random() * 1.4));
  const adRevenue = Math.round(80 + (prev.followers + followersGain) * 0.14);
  const post: VlogPost = {
    id: `post_${Date.now()}`,
    city: cityLabel,
    caption: `📸 ${cityLabel} · ${hourLabel} ${weatherLabel} 实拍打卡 #湾区人生`,
    score,
    likes,
    followersGain,
    adRevenue,
    thumbnailDataUrl: thumb,
    createdAt: new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" }),
  };
  const next: VlogAndFitnessState = {
    ...prev,
    followers: prev.followers + followersGain,
    totalAdRevenue: prev.totalAdRevenue + adRevenue,
    posts: [post, ...prev.posts].slice(0, 6),
  };
  saveVlogAndFitnessState(next);
  return {
    next,
    post,
    toast: `📸 大片发布成功！构图评分 ${score} 分，涨粉 +${followersGain}，获湾区商单分成 +¥${adRevenue}！`,
  };
}
