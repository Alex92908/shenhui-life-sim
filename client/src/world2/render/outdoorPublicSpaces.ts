import * as THREE from "three";
import { createGLTFLoader } from "../gameplay/modelLoader";

export interface OutdoorPublicSpacesOptions {
  scene: THREE.Scene;
  groundHeightAt: (x: number, z: number) => number;
  isBlocked: (x: number, z: number, radius: number) => boolean;
  anchor: { x: number; z: number };
}

export interface OutdoorActivitySpot {
  id: "basketball" | "pingpong" | "fitness" | "bars" | "playground" | "pavilion" | "ev_charge" | "parcel";
  emoji: string;
  title: string;
  subtitle: string;
  actionLabel: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  radius: number;
}

export interface OutdoorPublicSpaces {
  update: (playerPos: { x: number; z: number }) => void;
  setActiveSportHide: (mode: "none" | "basketball" | "pingpong") => void;
  setSwingAngle: (rad: number) => { x: number; y: number; z: number };
  setWalkerPhase: (rad: number) => void;
  relocateToAnchor: (anchor: { x: number; z: number }) => void;
  nearestActivity: (playerPos: { x: number; z: number }) => OutdoorActivitySpot | null;
  listZones: () => { id: string; name: string; x: number; z: number }[];
  dispose: () => void;
}

const MAX_RENDER_DIST_SQ = 185 * 185;

function findClearSite(
  preferredX: number,
  preferredZ: number,
  radius: number,
  isBlocked: (x: number, z: number, r: number) => boolean,
): { x: number; z: number } {
  if (!isBlocked(preferredX, preferredZ, radius)) return { x: preferredX, z: preferredZ };
  for (let ring = 1; ring <= 14; ring++) {
    const dist = ring * 18;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const x = preferredX + Math.cos(a) * dist;
      const z = preferredZ + Math.sin(a) * dist;
      if (!isBlocked(x, z, radius)) return { x, z };
    }
  }
  return { x: preferredX, z: preferredZ };
}

function flushSurfaceMat(color: number, roughness: number, offsetFactor: number) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    polygonOffset: true,
    polygonOffsetFactor: offsetFactor,
    polygonOffsetUnits: offsetFactor,
  });
}

function makeFlushPlane(w: number, d: number, mat: THREE.Material, y: number, x = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y, z);
  m.receiveShadow = true;
  return m;
}

/**
 * Spawns distance-culled (>185m) flush walkable outdoor public spaces with interactive sports & activities:
 *   1. 露天地面智慧停车场 & 新能源超充站 (flush asphalt bays, gatehouse/boom barrier, 4x EV superchargers)
 *   2. 社区体育休闲公园 (flush basketball court + hollow-rim hoops, ping-pong, outdoor gym, kids playground, pavilion)
 *   3. 住宅小区公共院落 (security gatehouse, Fengchao parcel lockers, neighborhood street-diner corner)
 */
export function createOutdoorPublicSpaces(opts: OutdoorPublicSpacesOptions): OutdoorPublicSpaces {
  const root = new THREE.Group();
  root.name = "gba-outdoor-public-spaces";
  opts.scene.add(root);

  const loader = createGLTFLoader();
  const glbCache = new Map<string, Promise<THREE.Object3D | null>>();
  let disposed = false;

  const loadGlb = (file: string): Promise<THREE.Object3D | null> => {
    let p = glbCache.get(file);
    if (!p) {
      p = new Promise((resolve) => {
        loader.load(
          `/models/world/interiors/blender-designed/${file}.glb?v=5`,
          (gltf) => resolve(gltf.scene),
          undefined,
          () => resolve(null),
        );
      });
      glbCache.set(file, p);
    }
    return p;
  };

  const sportHideGroups: { basketball: THREE.Group; pingpong: THREE.Group } = {
    basketball: new THREE.Group(),
    pingpong: new THREE.Group(),
  };
  sportHideGroups.basketball.name = "park-static-basketball";
  sportHideGroups.pingpong.name = "park-static-pingpong";

  const placeProp = (parent: THREE.Group, file: string, x: number, z: number, rotY = 0, scale = 1) => {
    void loadGlb(file).then((tpl) => {
      if (disposed || !tpl) return;
      const inst = tpl.clone(true);
      inst.position.set(x, 0.0, z);
      inst.rotation.y = rotY;
      inst.scale.setScalar(scale);
      parent.add(inst);
    });
  };

  interface ZoneDef {
    id: string;
    name: string;
    dx: number;
    dz: number;
    radius: number;
    x: number;
    z: number;
    group: THREE.Group;
    localActivities: (Omit<OutdoorActivitySpot, "x" | "y" | "z"> & { lx: number; ly: number; lz: number })[];
  }
  const zones: ZoneDef[] = [];

  const createZone = (id: string, name: string, dx: number, dz: number, radius: number) => {
    const pos = findClearSite(opts.anchor.x + dx, opts.anchor.z + dz, radius, opts.isBlocked);
    const group = new THREE.Group();
    group.name = `outdoor-zone-${id}`;
    // Sit flush on the real ground (y = groundHeightAt) so feet NEVER sink into thick slabs!
    group.position.set(pos.x, opts.groundHeightAt(pos.x, pos.z), pos.z);
    root.add(group);
    const zone: ZoneDef = { id, name, dx, dz, radius, x: pos.x, z: pos.z, group, localActivities: [] };
    zones.push(zone);
    return zone;
  };

  // 1. 露天地面智慧停车场 & 新能源超充站 (24m x 18m)
  const parkLotZone = createZone("open_parking", "露天地面智慧停车场 · 超充站", 42, -52, 14);
  {
    const parkLot = parkLotZone.group;
    parkLot.add(makeFlushPlane(24, 18, flushSurfaceMat(0x363b42, 0.88, -1), 0.005));
    const lineMat = flushSurfaceMat(0xeff3f8, 0.65, -2);
    const evMat = flushSurfaceMat(0x16a34a, 0.72, -2);
    for (let i = 0; i <= 6; i++) {
      const lx = -9.6 + i * 3.2;
      for (const lz of [-6.0, 6.0]) {
        parkLot.add(makeFlushPlane(0.14, 5.2, lineMat, 0.009, lx, lz));
      }
    }
    for (let i = 0; i < 4; i++) {
      parkLot.add(makeFlushPlane(2.7, 4.8, evMat, 0.008, -8.0 + i * 3.2, -6.0));
      placeProp(parkLot, "life_ev_charger", -8.0 + i * 3.2, -8.5, 0);
    }
    placeProp(parkLot, "life_parking_barrier", -8.5, 8.2, 0);
    placeProp(parkLot, "life_parking_pillar", 10.2, -7.8, 0);
    placeProp(parkLot, "life_parking_pillar", 10.2, 7.8, 0);
    parkLotZone.localActivities.push({
      id: "ev_charge", emoji: "⚡", title: "露天 800V 液冷超充站", subtitle: "新能源极速补能",
      actionLabel: "极速超充焕新 [E]", lx: -3.2, ly: 0, lz: -6.0, yaw: 0, radius: 5.2,
    });
  }

  // 2. 社区体育休闲公园 (26m x 20m) — flush surface + playable basketball, ping-pong, fitness, playground & pavilion!
  const commParkZone = createZone("community_park", "湾区社区体育休闲公园", -46, -54, 15);
  {
    const commPark = commParkZone.group;
    commPark.add(makeFlushPlane(26, 20, flushSurfaceMat(0x4b7d42, 0.92, -1), 0.004));
    commPark.add(sportHideGroups.basketball);
    commPark.add(sportHideGroups.pingpong);
    sportHideGroups.basketball.add(makeFlushPlane(11.5, 15.0, flushSurfaceMat(0x2563eb, 0.78, -2), 0.008, -5.8, 0));
    const keyMat = flushSurfaceMat(0xc2410c, 0.78, -3);
    for (const kz of [-5.2, 5.2]) {
      sportHideGroups.basketball.add(makeFlushPlane(4.2, 3.8, keyMat, 0.011, -5.8, kz));
    }
    placeProp(sportHideGroups.basketball, "life_basketball_hoop", -5.8, -7.2, 0);
    placeProp(sportHideGroups.basketball, "life_basketball_hoop", -5.8, 7.2, Math.PI);
    placeProp(commPark, "life_park_pavilion", 6.2, -5.2, 0);
    // Align static ping-pong table North-South (Math.PI / 2) to match playable table tennis orientation 1:1
    placeProp(sportHideGroups.pingpong, "life_pingpong_table", 6.2, 0.5, Math.PI / 2);
    placeProp(commPark, "life_park_fitness", 4.5, 5.8, 0);
    // Live pivoting Space Walker pedal arms + inward-offset charcoal footplates (exact hip-width ±0.12m, top y = 0.295m!)
    const walkerBarMat = new THREE.MeshStandardMaterial({ color: 0xf2c214, roughness: 0.36 });
    const walkerPadMat = new THREE.MeshStandardMaterial({ color: 0x2a2d34, roughness: 0.72 });
    const makeWalkerArm = (dz: number, inwardSign: number) => {
      const piv = new THREE.Group();
      piv.position.set(4.5 - 1.05, 1.44, 5.8 + dz);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.17, 10), walkerBarMat);
      arm.position.set(0, -0.585, 0);
      const bracket = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.10, 8), walkerBarMat);
      bracket.rotation.x = Math.PI / 2;
      bracket.position.set(0, -1.17, inwardSign * 0.05);
      const footplate = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.05, 0.14), walkerPadMat);
      footplate.position.set(0, -1.17, inwardSign * 0.10);
      piv.add(arm, bracket, footplate);
      commPark.add(piv);
      return piv;
    };
    // Facing -X: +Z is player's Left side, -Z is player's Right side
    commPark.userData.walkerPivotL = makeWalkerArm(0.22, -1);
    commPark.userData.walkerPivotR = makeWalkerArm(-0.22, 1);
    placeProp(commPark, "life_kids_playground", 9.6, 5.8, 0);
    // Live pivoting left swing (chains + seat + rider anchor) mounted on the exact top crossbar (y = 2.18m)
    const swingPivot = new THREE.Group();
    swingPivot.name = "park-live-swing-pivot";
    swingPivot.position.set(9.6 + 0.62, 2.18, 5.8);
    const chainMat = new THREE.MeshStandardMaterial({ color: 0xdbe2ea, metalness: 0.9, roughness: 0.18 });
    const seatMat = new THREE.MeshStandardMaterial({ color: 0xd93848, roughness: 0.42 });
    for (const dx of [-0.16, 0.16]) {
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.62, 8), chainMat);
      chain.position.set(dx, -0.81, 0);
      swingPivot.add(chain);
    }
    const seatBoard = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.22), seatMat);
    seatBoard.position.set(0, -1.63, 0);
    swingPivot.add(seatBoard);
    const swingSeatAnchor = new THREE.Object3D();
    swingSeatAnchor.position.set(0, -1.61, 0.02);
    swingPivot.add(swingSeatAnchor);
    commPark.add(swingPivot);
    commPark.userData.swingPivot = swingPivot;
    commPark.userData.swingSeatAnchor = swingSeatAnchor;
    commParkZone.localActivities.push(
      { id: "basketball", emoji: "🏀", title: "社区标准篮球场", subtitle: "空心篮框 · 投篮与 3v3 对抗", actionLabel: "开始打篮球 [E]", lx: -5.8, ly: 0, lz: 0, yaw: 0, radius: 7.5 },
      { id: "pingpong", emoji: "🏓", title: "社区户外乒乓球台", subtitle: "国球对拉切磋", actionLabel: "开始打乒乓球 [E]", lx: 6.2, ly: 0, lz: 0.5, yaw: Math.PI, radius: 3.4 },
      { id: "fitness", emoji: "🏃", title: "社区太空漫步机", subtitle: "双手扶杆 · 双脚踏板漫步", actionLabel: "踏上漫步机锻炼 [E]", lx: 3.45, ly: 0.295, lz: 5.8, yaw: -Math.PI / 2, radius: 1.9 },
      { id: "bars", emoji: "💪", title: "社区双杠 / 单杠区", subtitle: "臂屈伸与引体向上", actionLabel: "上杠做臂屈伸 [E]", lx: 5.55, ly: 0.34, lz: 5.8, yaw: Math.PI / 2, radius: 2.0 },
      { id: "playground", emoji: "🎠", title: "小区滑梯与双人秋千", subtitle: "童趣秋千放松", actionLabel: "坐上秋千摇荡 [E]", lx: 10.22, ly: 0.42, lz: 5.8, yaw: 0, radius: 3.4 },
      { id: "pavilion", emoji: "🍵", title: "岭南四角景观凉亭", subtitle: "石桌石凳乘凉", actionLabel: "坐石凳乘凉 [E]", lx: 6.2, ly: 0.14, lz: -4.28, yaw: Math.PI, radius: 3.6 },
    );
  }

  // 3. 住宅小区公共院落 & 丰巢驿站/夜市角 (20m x 16m)
  const compoundZone = createZone("residential_compound", "住宅小区公共院落 · 驿站与苍蝇馆子外摆", 48, 52, 13);
  {
    const compound = compoundZone.group;
    compound.add(makeFlushPlane(20, 16, flushSurfaceMat(0xc9c3b8, 0.86, -1), 0.004));
    placeProp(compound, "life_parking_barrier", -6.2, 6.2, 0);
    placeProp(compound, "life_parcel_locker", 4.5, -6.5, 0);
    placeProp(compound, "life_parcel_locker", 7.8, -6.5, 0);
    placeProp(compound, "life_park_pavilion", -5.2, -3.5, 0);
    placeProp(compound, "life_diner_table", 2.4, 2.2, 0);
    placeProp(compound, "life_diner_table", 6.0, 2.2, 0.6);
    placeProp(compound, "life_diner_table", 4.2, 5.0, 0.3);
    compoundZone.localActivities.push(
      { id: "parcel", emoji: "📦", title: "小区丰巢智能快递柜", subtitle: "扫码开柜取件", actionLabel: "扫码取快递 (+随机奖励) [E]", lx: 6.1, ly: 0, lz: -6.5, yaw: 0, radius: 3.8 },
      { id: "pavilion", emoji: "🍵", title: "小区庭院凉亭", subtitle: "坐石凳乘凉休整", actionLabel: "坐石凳乘凉 [E]", lx: -5.2, ly: 0.14, lz: -2.58, yaw: Math.PI, radius: 3.6 },
    );
  }

  return {
    update(playerPos) {
      for (const z of zones) {
        const dx = playerPos.x - z.x;
        const dz = playerPos.z - z.z;
        z.group.visible = dx * dx + dz * dz <= MAX_RENDER_DIST_SQ;
      }
    },
    setActiveSportHide(mode) {
      sportHideGroups.basketball.visible = mode !== "basketball";
      sportHideGroups.pingpong.visible = mode !== "pingpong";
    },
    setSwingAngle(rad) {
      const pivot = commParkZone.group.userData.swingPivot as THREE.Group | undefined;
      const anchor = commParkZone.group.userData.swingSeatAnchor as THREE.Object3D | undefined;
      if (pivot && anchor) {
        pivot.rotation.x = rad;
        pivot.updateMatrixWorld(true);
        const wp = anchor.getWorldPosition(new THREE.Vector3());
        return { x: wp.x, y: wp.y, z: wp.z };
      }
      return { x: commParkZone.x + 10.22, y: commParkZone.group.position.y + 0.56, z: commParkZone.z + 5.8 };
    },
    setWalkerPhase(rad) {
      const pL = commParkZone.group.userData.walkerPivotL as THREE.Group | undefined;
      const pR = commParkZone.group.userData.walkerPivotR as THREE.Group | undefined;
      if (pL) pL.rotation.z = -rad;
      if (pR) pR.rotation.z = rad;
    },
    relocateToAnchor(anchor) {
      for (const z of zones) {
        const pos = findClearSite(anchor.x + z.dx, anchor.z + z.dz, z.radius, opts.isBlocked);
        z.x = pos.x;
        z.z = pos.z;
        z.group.position.set(pos.x, opts.groundHeightAt(pos.x, pos.z), pos.z);
        z.group.visible = true;
      }
    },
    nearestActivity(playerPos) {
      let best: OutdoorActivitySpot | null = null;
      let bestDist = Infinity;
      for (const z of zones) {
        for (const a of z.localActivities) {
          const wx = z.x + a.lx;
          const wz = z.z + a.lz;
          const d = Math.hypot(playerPos.x - wx, playerPos.z - wz);
          if (d <= a.radius && d < bestDist) {
            bestDist = d;
            best = {
              id: a.id, emoji: a.emoji, title: a.title, subtitle: a.subtitle, actionLabel: a.actionLabel,
              x: wx, y: z.group.position.y + a.ly, z: wz, yaw: a.yaw, radius: a.radius,
            };
          }
        }
      }
      return best;
    },
    listZones() {
      return zones.map(({ id, name, x, z }) => ({ id, name, x, z }));
    },
    dispose() {
      disposed = true;
      root.removeFromParent();
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((mat) => mat?.dispose());
        }
      });
    },
  };
}
