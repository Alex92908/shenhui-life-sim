import * as THREE from "three";
import { applyCyclingLimbIK, bindRideHand, mixamoBone, rotateBoneToward, type CharacterActor, type CharacterRig } from "./character";
import { alignRideSeat } from "./rideContacts";
import { createGLTFLoader } from "./modelLoader";

export interface DragonBoatHudState {
  active: boolean;
  distanceM: number;
  targetDistanceM: number;
  speedMps: number;
  rank: number;
  combo: number;
  beatPhase: number; // 0..1 (sweet spot 0.78..1.0 or 0..0.22)
  inSweetSpot: boolean;
  elapsedSec: number;
  finished: boolean;
  rewardYuan: number;
  toast: string;
}

export interface DragonBoatSystem {
  readonly active: boolean;
  prepare(): Promise<void>;
  start(anchor: { x: number; y: number; z: number }): { spawnX: number; spawnZ: number; toast: string };
  stop(): void;
  posePlayer(actor: CharacterActor, dt: number): boolean;
  paddleStroke(): { perfect: boolean; toast: string };
  steer(dir: number): void;
  update(dt: number): { hud: DragonBoatHudState; playerWorldPos: { x: number; y: number; z: number } | null; finishedRewardYuan: number; toast: string };
  getHudState(): DragonBoatHudState;
  dispose(): void;
}

function buildDragonBoatMesh(hullHex: number, accentHex: number): THREE.Group {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshPhysicalMaterial({ color: hullHex, roughness: 0.28, metalness: 0.15, clearcoat: 0.8 });
  const goldMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.25, metalness: 0.75 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.65 });

  // Tapered long cedar dragon boat hull
  const hullGeo = new THREE.CylinderGeometry(0.52, 0.42, 9.6, 12, 1, false);
  hullGeo.rotateX(Math.PI / 2);
  hullGeo.scale(1.0, 0.55, 1.0);
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.position.y = 0.24;
  g.add(hull);

  // Carved gilded dragon head bow
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 1.35, 10), goldMat);
  neck.position.set(0, 0.85, 5.1);
  neck.rotation.x = 0.55;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.44, 0.72), goldMat);
  head.position.set(0, 1.42, 5.55);
  const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.48, 8), goldMat);
  hornL.position.set(-0.14, 1.78, 5.35);
  hornL.rotation.set(-0.3, 0, 0.28);
  const hornR = hornL.clone();
  hornR.position.x = 0.14;
  hornR.rotation.z = -0.28;
  g.add(neck, head, hornL, hornR);

  // Upturned gilded dragon tail stern
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.5, 8), goldMat);
  tail.position.set(0, 0.95, -5.2);
  tail.rotation.x = -0.6;
  g.add(tail);

  // Traditional red war drum at bow
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.42, 14), new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.4 }));
  drum.position.set(0, 0.68, 3.3);
  g.add(drum);

  // Twin side oar racks
  for (let i = -3; i <= 2; i++) {
    for (const side of [-1, 1]) {
      const oar = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 1.65, 6), woodMat);
      oar.position.set(side * 0.78, 0.32, i * 1.15);
      oar.rotation.z = side * 0.55;
      oar.name = "dragon-oar";
      g.add(oar);
    }
  }
  return g;
}

interface DragonBoatPaddle {
  pivot: THREE.Object3D;
  rest: THREE.Quaternion;
  side: number;
  row: number;
  upperGrip: THREE.Object3D;
  lowerGrip: THREE.Object3D;
}
interface DragonBoatRower {
  actor: CharacterActor;
  paddle: DragonBoatPaddle;
}
const PLAYER_BENCH = 3;
const HULL_SCALE = 0.86;

export function createDragonBoatSystem(
  scene: THREE.Scene,
  warmObject?: (model: THREE.Object3D, ready: () => void) => void,
  crewRig?: CharacterRig,
): DragonBoatSystem {
  const root = new THREE.Group();
  root.name = "world2-dragon-boat-race";
  root.visible = false;
  scene.add(root);

  const playerBoat = buildDragonBoatMesh(0xdc2626, 0xfacc15);
  const rivalBoat1 = buildDragonBoatMesh(0x0284c7, 0xf8fafc);
  const rivalBoat2 = buildDragonBoatMesh(0x16a34a, 0xfde047);
  const boats = [playerBoat, rivalBoat1, rivalBoat2];
  const fallbackHulls = boats.map((boat) => [...boat.children]);
  const boatPaddles = new Map<THREE.Group, DragonBoatPaddle[]>();
  const crew: DragonBoatRower[] = [];
  const playerSeat = new THREE.Vector3(0, 0.54, 0);
  let playerPaddle: DragonBoatPaddle | undefined;
  let nextCrewPoseAt = 0;
  let assets: Promise<void> | undefined;
  const waitForRenderAssets = (model: THREE.Object3D) => warmObject
    ? new Promise<void>((ready) => warmObject(model, ready))
    : Promise.resolve();
  // Dedicated translucent emerald-blue river regatta water lane so the 3D course is always crisp & bright
  const riverSurface = new THREE.Mesh(
    new THREE.PlaneGeometry(46, 360),
    new THREE.MeshPhysicalMaterial({
      color: 0x0284c7,
      roughness: 0.18,
      metalness: 0.08,
      clearcoat: 0.9,
      transparent: true,
      opacity: 0.86,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  riverSurface.rotation.x = -Math.PI / 2;
  root.add(riverSurface, playerBoat, rivalBoat1, rivalBoat2);

  // Floating finish gate buoys
  const finishGate = new THREE.Group();
  const buoyGeo = new THREE.CylinderGeometry(0.38, 0.45, 2.4, 12);
  const buoyMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.45 });
  const bL = new THREE.Mesh(buoyGeo, buoyMat);
  bL.position.set(-9, 1.0, 0);
  const bR = new THREE.Mesh(buoyGeo, buoyMat);
  bR.position.set(9, 1.0, 0);
  const banner = new THREE.Mesh(new THREE.BoxGeometry(18.6, 0.75, 0.25), new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0x991b1b, emissiveIntensity: 0.35 }));
  banner.position.set(0, 2.6, 0);
  finishGate.add(bL, bR, banner);
  root.add(finishGate);
  const prepare = () => assets ??= loadRaceAssets();
  function loadRaceAssets() {
    warmObject?.(riverSurface, () => {});
    return createGLTFLoader().loadAsync("./models/world/activities/lingnan-dragon-boat.glb?v=solid-deck-5").then(async (gltf) => {
      if (!root.parent) return;
      gltf.scene.name = "dragon-boat-hull";
      gltf.scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) { obj.castShadow = false; obj.receiveShadow = true; }
      });
      // Accept a cached, older export as well as the corrected Y-up hull.
      const dimensions = new THREE.Box3().setFromObject(gltf.scene).getSize(new THREE.Vector3());
      if (dimensions.y > dimensions.z * 2) gltf.scene.rotation.x = Math.PI / 2;
      await waitForRenderAssets(gltf.scene);
      if (!root.parent) return;
      let prepareCrew: (() => Promise<void>) | undefined;
      for (const [i, boat] of boats.entries()) {
        for (const child of fallbackHulls[i]!) child.visible = false;
        const model = gltf.scene.clone(true);
        model.name = "lingnan-dragon-boat-blender";
        model.scale.setScalar(HULL_SCALE);
        boat.add(model);
        const paddles: DragonBoatPaddle[] = [];
        model.traverse((pivot) => {
          const match = /^Paddle_([LR])_(\d{2})$/.exec(pivot.name);
          if (!match) return;
          const upperGrip = pivot.children.find((child) => child.name.startsWith("Top_Grip"));
          const lowerGrip = pivot.children.find((child) => child.name.startsWith("Lower_Grip"));
          if (!upperGrip || !lowerGrip) return;
          paddles.push({
            pivot, rest: pivot.quaternion.clone(), side: match[1] === "L" ? -1 : 1,
            row: Number(match[2]), upperGrip, lowerGrip,
          });
        });
        boatPaddles.set(boat, paddles);
        if (boat !== playerBoat) continue;
        playerPaddle = paddles.find((paddle) => paddle.row === PLAYER_BENCH);
        const seatId = `Seat_${String(PLAYER_BENCH).padStart(2, "0")}`;
        const seat = model.getObjectByName(seatId);
        if (seat) {
          playerSeat.copy(seat.position).multiplyScalar(HULL_SCALE);
          playerSeat.y += 0.11;
        }
        prepareCrew = async () => {
          for (const paddle of paddles) {
            const seat = model.getObjectByName(`Seat_${String(paddle.row).padStart(2, "0")}`);
            if (!seat) continue;
            if (paddle.row === PLAYER_BENCH || crewRig?.kind !== "glb") continue;
            // Stagger character allocation and publish each rower only after warmup.
            await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
            if (!root.parent) return;
            const actor = crewRig.createActor({
              faceSeed: `dragon-boat-${paddle.row}-${paddle.side}`,
              shirt: paddle.side < 0 ? 0x9f2724 : 0xb43f29,
              pants: 0x292723,
            });
            actor.group.name = `dragon-boat-crew-${paddle.row}-${paddle.side}`;
            actor.group.traverse((part) => { if (part instanceof THREE.Mesh) part.castShadow = false; });
            playerBoat.add(actor.group);
            actor.group.visible = false;
            crew.push({ actor, paddle });
            actor.setUmbrella?.(false);
            actor.setRaincoat?.(false);
            actor.setFacing(0);
            actor.setState("sit");
            const hips = seat.position.clone().multiplyScalar(HULL_SCALE);
            hips.x = paddle.side * 0.36;
            hips.y += 0.11;
            actor.update(0.35, () => alignRideSeat(actor.group, hips));
            braceFeet(actor, hips);
            bindPaddle(actor, paddle, playerBoat);
            void waitForRenderAssets(actor.group).then(() => {
              if (root.parent) actor.group.visible = true;
            });
          }
        };
      }
      void prepareCrew?.();
    }).catch((error) => console.warn("Dragon boat GLB failed; using bundled fallback", error));
  }

  const TARGET_DISTANCE_M = 280;
  let active = false;
  let anchorPos = new THREE.Vector3(36611, 0.05, -5304);
  let distPlayer = 0;
  let distRival1 = 0;
  let distRival2 = 0;
  let lateralX = 0;
  let steerInput = 0;
  let speedMps = 4.2;
  let combo = 0;
  let beatTimer = 0;
  let paddlePhase = 0;
  let elapsedSec = 0;
  let finished = false;
  let rewardYuan = 0;
  let rewardEmitted = false;
  let lastToast = "";

  const oarMotion = new THREE.Euler(0, 0, 0, "YXZ");
  const oarRotation = new THREE.Quaternion();
  const topHand = new THREE.Vector3();
  const lowerHand = new THREE.Vector3();
  const handApproach = new THREE.Vector3();
  const orientation = new THREE.Quaternion();
  const worldSeat = new THREE.Vector3();
  const actorSeat = new THREE.Vector3();
  const footLocal = new THREE.Vector3();
  const footWorld = new THREE.Vector3();
  const toeWorld = new THREE.Vector3();
  const toeTarget = new THREE.Vector3();
  const knee = new THREE.Vector3();
  const braceFeet = (actor: CharacterActor, hips: THREE.Vector3) => {
    const group = actor.group;
    for (const side of ["Left", "Right"] as const) {
      const sign = side === "Left" ? 1 : -1;
      const x = hips.x + sign * 0.095;
      const z = hips.z + 0.45;
      playerBoat.localToWorld(footWorld.set(x, 0.25, z));
      group.worldToLocal(footLocal.copy(footWorld));
      playerBoat.localToWorld(toeWorld.set(x, 0.20, z + 0.15));
      group.worldToLocal(knee.copy(toeWorld));
      knee.y += 0.29;
      applyCyclingLimbIK(group, side, "UpLeg", "Leg", "Foot", sign, footLocal, knee);
      const foot = mixamoBone(group, `${side}Foot`);
      const toe = mixamoBone(group, `${side}ToeBase`);
      if (foot && toe) {
        foot.getWorldPosition(toeTarget).add(toeWorld.sub(footWorld));
        rotateBoneToward(group, foot, toe, toeTarget);
      }
    }
  };
  const bindPaddle = (actor: CharacterActor, paddle: DragonBoatPaddle, boat: THREE.Group) => {
    paddle.upperGrip.getWorldPosition(topHand);
    paddle.lowerGrip.getWorldPosition(lowerHand);
    boat.getWorldQuaternion(orientation);
    handApproach.set(0, 0.12, -1).normalize().applyQuaternion(orientation);
    const outer = paddle.side < 0 ? "Right" : "Left";
    const inner = outer === "Left" ? "Right" : "Left";
    bindRideHand(actor.group, outer, lowerHand, handApproach, true);
    bindRideHand(actor.group, inner, topHand, handApproach, true);
    actor.gripHand?.(outer);
    actor.gripHand?.(inner);
  };

  const animateOars = (boat: THREE.Group, phase: number, updateCrew: boolean) => {
    const paddles = boatPaddles.get(boat);
    if (paddles?.length) {
      for (const paddle of paddles) {
        if (boat === playerBoat && paddle !== playerPaddle && !updateCrew) continue;
        const t = phase + paddle.row * 0.11;
        oarMotion.set(Math.sin(t) * 0.20, paddle.side * Math.sin(t) * 0.16, paddle.side * Math.cos(t) * 0.065);
        paddle.pivot.quaternion.copy(oarRotation.setFromEuler(oarMotion)).multiply(paddle.rest);
      }
      return;
    }
    for (const child of boat.children) {
      if (child.name === "dragon-oar") child.rotation.x = Math.sin(phase) * 0.62;
    }
  };

  const computeRank = () => {
    let r = 1;
    if (distRival1 > distPlayer) r += 1;
    if (distRival2 > distPlayer) r += 1;
    return r;
  };

  const getHudState = (): DragonBoatHudState => {
    const beatPhase = (beatTimer * 1.85) % 1;
    const inSweetSpot = beatPhase >= 0.74 || beatPhase <= 0.22;
    return {
      active,
      distanceM: Math.round(distPlayer),
      targetDistanceM: TARGET_DISTANCE_M,
      speedMps: Number(speedMps.toFixed(1)),
      rank: computeRank(),
      combo,
      beatPhase,
      inSweetSpot,
      elapsedSec,
      finished,
      rewardYuan,
      toast: lastToast,
    };
  };

  return {
    get active() {
      return active;
    },

    prepare,

    start(anchor) {
      void prepare();
      active = true;
      finished = false;
      rewardEmitted = false;
      rewardYuan = 0;
      distPlayer = 0;
      distRival1 = 0;
      distRival2 = 0;
      lateralX = 0;
      steerInput = 0;
      speedMps = 5.2;
      combo = 0;
      beatTimer = 0;
      paddlePhase = 0;
      elapsedSec = 0;
      nextCrewPoseAt = 0;
      anchorPos.set(anchor.x, Math.max(0.05, anchor.y), anchor.z);
      root.visible = true;
      riverSurface.position.set(anchorPos.x, anchorPos.y - 0.02, anchorPos.z + TARGET_DISTANCE_M * 0.48);
      finishGate.position.set(anchorPos.x, anchorPos.y, anchorPos.z + TARGET_DISTANCE_M);
      for (const boat of boats) boat.rotation.set(0, 0, 0);
      playerBoat.position.set(anchorPos.x, anchorPos.y, anchorPos.z);
      rivalBoat1.position.set(anchorPos.x - 5.2, anchorPos.y, anchorPos.z);
      rivalBoat2.position.set(anchorPos.x + 5.2, anchorPos.y, anchorPos.z);
      lastToast = "🐉 端午龙舟竞渡开赛！跟着鼓点按 [空格] 合拍划桨提速，[A/D] 控船漂移！";
      return { spawnX: anchorPos.x, spawnZ: anchorPos.z, toast: lastToast };
    },

    stop() {
      active = false;
      finished = false;
      root.visible = false;
    },

    posePlayer(actor, dt) {
      if (!active || !playerPaddle || !actor.group.parent) return false;
      playerBoat.localToWorld(worldSeat.copy(playerSeat));
      actorSeat.copy(worldSeat);
      actor.group.parent.worldToLocal(actorSeat);
      actor.setUmbrella?.(false);
      actor.setRaincoat?.(false);
      actor.setFacing(playerBoat.rotation.y);
      actor.setState("sit");
      actor.update(dt, () => alignRideSeat(actor.group, actorSeat));
      braceFeet(actor, playerSeat);
      bindPaddle(actor, playerPaddle, playerBoat);
      return true;
    },

    paddleStroke() {
      if (!active || finished) return { perfect: false, toast: "" };
      const beatPhase = (beatTimer * 1.85) % 1;
      const perfect = beatPhase >= 0.74 || beatPhase <= 0.22;
      if (perfect) {
        combo += 1;
        const boost = Math.min(5.2, 2.4 + combo * 0.28);
        speedMps = Math.min(18.5, speedMps + boost);
        lastToast = `🥁 鼓点完美合拍！连击 ×${combo}，龙舟破浪加速（${speedMps.toFixed(1)} m/s）！`;
      } else {
        combo = 0;
        speedMps = Math.min(13.0, speedMps + 1.0);
        lastToast = "🌊 划桨略微抢拍，留意鼓点高亮区按空格冲刺！";
      }
      return { perfect, toast: lastToast };
    },

    steer(dir: number) {
      steerInput = Math.max(-1, Math.min(1, dir));
    },

    update(dt) {
      if (!active) {
        return { hud: getHudState(), playerWorldPos: null, finishedRewardYuan: 0, toast: "" };
      }
      const cdt = Math.min(0.05, Math.max(0.001, dt));
      let finishedRewardYuan = 0;
      let toast = "";

      if (!finished) {
        elapsedSec += cdt;
        beatTimer += cdt;
        // Natural water drag
        speedMps = Math.max(4.6, speedMps - cdt * 2.1);
        distPlayer += speedMps * cdt;
        lateralX = THREE.MathUtils.clamp(lateralX + steerInput * cdt * 4.5, -3.2, 3.2);
        steerInput *= 0.88;

        // Rival dragon boats race with realistic wave surges
        const r1Speed = 9.8 + Math.sin(elapsedSec * 1.4) * 1.4;
        const r2Speed = 10.6 + Math.cos(elapsedSec * 1.7 + 1.1) * 1.6;
        distRival1 += r1Speed * cdt;
        distRival2 += r2Speed * cdt;

        const bob = Math.sin(elapsedSec * 4.2) * 0.034;
        playerBoat.position.set(anchorPos.x + lateralX, anchorPos.y + bob, anchorPos.z + distPlayer);
        playerBoat.rotation.set(Math.sin(elapsedSec * 3.1) * 0.007, steerInput * 0.08, -steerInput * 0.025);
        rivalBoat1.position.set(anchorPos.x - 5.2, anchorPos.y + bob * 0.9, anchorPos.z + distRival1);
        rivalBoat2.position.set(anchorPos.x + 5.2, anchorPos.y - bob * 0.9, anchorPos.z + distRival2);

        paddlePhase += cdt * (4.5 + speedMps * 0.45);
        const updateCrew = elapsedSec >= nextCrewPoseAt;
        animateOars(playerBoat, paddlePhase, updateCrew);
        animateOars(rivalBoat1, elapsedSec * 7.2, true);
        animateOars(rivalBoat2, elapsedSec * 7.6, true);
        if (updateCrew) {
          nextCrewPoseAt = elapsedSec + 1 / 30;
          for (const rower of crew) {
            if (rower.actor.group.visible) bindPaddle(rower.actor, rower.paddle, playerBoat);
          }
        }

        if (distPlayer >= TARGET_DISTANCE_M) {
          finished = true;
          const rank = computeRank();
          rewardYuan = rank === 1 ? 1200 : rank === 2 ? 750 : 420;
          lastToast = `🏆 端午龙舟冲线！第 ${rank} 名完赛（用时 ${elapsedSec.toFixed(1)}s，最高连击 ${combo}，奖金 +¥${rewardYuan}）！`;
          toast = lastToast;
          if (!rewardEmitted) {
            rewardEmitted = true;
            finishedRewardYuan = rewardYuan;
          }
        }
      }

      return {
        hud: getHudState(),
        playerWorldPos: playerBoat.localToWorld(worldSeat.copy(playerSeat)).clone(),
        finishedRewardYuan,
        toast,
      };
    },

    getHudState,

    dispose() {
      for (const rower of crew) rower.actor.dispose();
      crew.length = 0;
      scene.remove(root);
    },
  };
}

// ---------------------------------------------------------------------------
// 🍜 GBA Night Market Cooking & 🦁 Lingnan Martial Arts / Lion Dance Mini-Loops
// ---------------------------------------------------------------------------

export interface CookingDishSpec {
  id: string;
  name: string;
  city: string;
  icon: string;
  sellPrice: number;
  hungerRestore: number;
  moodRestore: number;
  sweetMin: number;
  sweetMax: number;
  steps: readonly string[];
}

export const GBA_COOKING_DISHES: readonly CookingDishSpec[] = [
  {
    id: "beef_hofun",
    name: "猛火干炒牛河",
    city: "广州 · 西关",
    icon: "🍜",
    sellPrice: 180,
    hungerRestore: 42,
    moodRestore: 18,
    sweetMin: 64,
    sweetMax: 88,
    steps: ["热锅滑油爆香姜葱", "下腌制嫩牛肉大火快炒", "入河粉豆芽颠勺出镬气", "沿锅边淋老抽生抽收汁"],
  },
  {
    id: "har_gow",
    name: "广式晶莹虾饺皇",
    city: "广州 · 荔湾",
    icon: "🥟",
    sellPrice: 240,
    hungerRestore: 35,
    moodRestore: 22,
    sweetMin: 52,
    sweetMax: 76,
    steps: ["澄面生粉开水烫面擀皮", "拍打鲜虾仁配笋丁调馅", "手工捏出十三道月牙褶", "竹笼旺火猛蒸 6 分钟"],
  },
  {
    id: "shunde_goose",
    name: "顺德荔枝木脆皮烧鹅",
    city: "佛山 · 顺德",
    icon: "🍗",
    sellPrice: 360,
    hungerRestore: 55,
    moodRestore: 28,
    sweetMin: 60,
    sweetMax: 84,
    steps: ["秘制南乳五香酱涂抹腹腔", "充气上皮水风干 4 小时", "荔枝炭火明炉匀速炙烤", "斩件淋酸梅酱金黄出炉"],
  },
];

export interface MartialChallengeSpec {
  id: string;
  name: string;
  venue: string;
  icon: string;
  rewardYuan: number;
  moves: ReadonlyArray<{ prompt: string; action: "strike" | "block" | "leap"; label: string }>;
}

export const LINGNAN_MARTIAL_CHALLENGES: readonly MartialChallengeSpec[] = [
  {
    id: "wing_chun",
    name: "佛山咏春木人桩·连环寸劲",
    venue: "佛山祖庙武馆",
    icon: "🥋",
    rewardYuan: 480,
    moves: [
      { prompt: "木人桩中路直逼！", action: "block", label: "摊手卸力" },
      { prompt: "破绽大开！", action: "strike", label: "日字冲拳" },
      { prompt: "下盘横扫来袭！", action: "leap", label: "转马腾挪" },
      { prompt: "贴身一寸决胜！", action: "strike", label: "咏春寸劲" },
    ],
  },
  {
    id: "lion_dance",
    name: "岭南醒狮·高杆梅花桩采青",
    venue: "佛山南海醒狮堂",
    icon: "🦁",
    rewardYuan: 620,
    moves: [
      { prompt: "锣鼓齐鸣起势！", action: "leap", label: "腾跃上桩" },
      { prompt: "单桩摇晃需稳重心！", action: "block", label: "马步稳桩" },
      { prompt: "高空生菜红包近在眼前！", action: "leap", label: "飞身采青" },
      { prompt: "落地三拜谢观众！", action: "strike", label: "醒狮吐福" },
    ],
  },
];
