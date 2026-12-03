/**
 * GBA Dynamic Construction & Demolition Crew System (`#world2`):
 *
 * Brings authentic Shenzhen / Greater Bay Area urban evolution to life across all 11 cities:
 *   1. `metro_road`     — 市政修路 & 深圳地铁蓝白围挡施工队 (excavator, dump truck, cones, beacons, L4 detour)
 *   2. `shop_reno`      — 沿街旺铺装修队 (scaffolding, green safety mesh, banner → opens into lit shopfront at 100%)
 *   3. `building_build` — 高层建设施工队 / 盖房子 (rotating tower crane, rising steel/curtain-wall stages)
 *   4. `demolition`     — 城中村旧改拆迁队 / 拆房子 (bulldozer + excavator, rubble, rising dust clouds)
 *
 * Performance:
 *   - Shared cached materials + cloned GLB heavy machinery (`tracked_excavator.glb`, `tracked_bulldozer.glb`, `heavy_truck.glb`)
 *   - Strict 190m distance culling so distant sites cost 0 GPU draw calls
 *   - Exposes `isBlocked(x, z, radius)` so AI traffic, Police, and L4 Autopilot detour around active fenced work zones
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createGLTFLoader } from "../gameplay/modelLoader";
import { GBA_ICONIC_PACK70_SITES } from "../data/gbaIconicPack";
import type { SliceRoad, WorldRegionId } from "../cityData";
import {
  GBA_11_CITY_PROJECTS,
  loadGba11ConstructionStore,
  saveGba11ConstructionSite,
} from "../data/gba11CityProjects";

export type ConstructionKind = "metro_road" | "shop_reno" | "building_build" | "demolition";

export interface ConstructionSiteInfo {
  id: string;
  kind: ConstructionKind;
  name: string;
  subtitle: string;
  x: number;
  z: number;
  yaw: number;
  halfW: number;
  halfL: number;
  progress: number; // 0..100
  stageLabel: string;
  invested: boolean;
  payoutClaimed: boolean;
  distanceM: number;
}

export interface ConstructionZonesSystem {
  update(
    dt: number,
    playerPos: { x: number; z: number },
    roads: ReadonlyArray<SliceRoad>,
    cityId: string,
    visible: boolean,
  ): { warningToast?: string; completedToast?: string; dividendEarned?: number };
  /** True if (x, z) intrudes into an active fenced construction / demolition zone (for L4 & vehicle avoidance). */
  isBlocked(x: number, z: number, radius?: number): boolean;
  getSites(playerPos: { x: number; z: number }): ConstructionSiteInfo[];
  forEachActiveSite(cb: (x: number, z: number, halfW: number, halfL: number) => void): void;
  advanceSite(siteId: string, deltaPct: number): { progress: number; completedNow: boolean; dividend: number };
  investInSite(siteId: string): boolean;
  dispose(): void;
}

interface InternalSite {
  id: string;
  kind: ConstructionKind;
  name: string;
  subtitle: string;
  x: number;
  z: number;
  yaw: number;
  halfW: number;
  halfL: number;
  progress: number;
  invested: boolean;
  payoutClaimed: boolean;
  group: THREE.Group;
  craneJib?: THREE.Object3D;
  excavatorRoot?: THREE.Object3D;
  bulldozerRoot?: THREE.Object3D;
  machineryNodes: THREE.Object3D[];
  beacons: THREE.Mesh[];
  dustPuffs: { mesh: THREE.Mesh; phase: number; baseX: number; baseZ: number }[];
  risingCore?: THREE.Mesh;
  demolishBlock?: THREE.Mesh;
  scaffoldGroup?: THREE.Group;
  completedShopGroup?: THREE.Group;
  lastWarnAt: number;
}

const CULL_RADIUS_M = 190;
const MACHINERY_URLS = {
  excavator: "./models/world/vehicles/tracked_excavator.glb",
  bulldozer: "./models/world/vehicles/tracked_bulldozer.glb",
  truck: "./models/world/vehicles/heavy_truck.glb",
} as const;

let cachedMachineryPromise: Promise<Partial<Record<keyof typeof MACHINERY_URLS, THREE.Object3D>>> | null = null;

function loadMachineryTemplates(): Promise<Partial<Record<keyof typeof MACHINERY_URLS, THREE.Object3D>>> {
  if (cachedMachineryPromise) return cachedMachineryPromise;
  const loader = createGLTFLoader();
  cachedMachineryPromise = Promise.all(
    (Object.entries(MACHINERY_URLS) as [keyof typeof MACHINERY_URLS, string][]).map(
      ([key, url]) =>
        new Promise<[keyof typeof MACHINERY_URLS, THREE.Object3D | null]>((resolve) => {
          loader.load(
            url,
            (gltf) => {
              const obj = gltf.scene;
              const box = new THREE.Box3().setFromObject(obj);
              const size = box.getSize(new THREE.Vector3());
              const targetLen = key === "truck" ? 7.2 : key === "excavator" ? 5.6 : 4.8;
              const maxDim = Math.max(size.x, size.z, 0.01);
              const s = targetLen / maxDim;
              obj.scale.setScalar(s);
              obj.updateMatrixWorld(true);
              const box2 = new THREE.Box3().setFromObject(obj);
              obj.position.y -= box2.min.y;
              obj.updateMatrixWorld(true);
              // De-interleave & normalize attributes to Float32 so mergeGeometries NEVER returns null
              // on Draco/quantized GLB meshes, collapsing ~65 draw calls per machine into ~3-5!
              const toCleanFloat32Geo = (src: THREE.BufferGeometry, worldMat: THREE.Matrix4): THREE.BufferGeometry | null => {
                const posAttr = src.getAttribute("position");
                if (!posAttr || posAttr.count === 0) return null;
                const idx = src.index;
                const vertCount = idx ? idx.count : posAttr.count;
                const posOut = new Float32Array(vertCount * 3);
                const normOut = new Float32Array(vertCount * 3);
                const uvOut = new Float32Array(vertCount * 2);
                const normAttr = src.getAttribute("normal");
                const uvAttr = src.getAttribute("uv");
                const v = new THREE.Vector3();
                const n = new THREE.Vector3();
                const normalMat = new THREE.Matrix3().getNormalMatrix(worldMat);
                for (let i = 0; i < vertCount; i++) {
                  const vi = idx ? idx.getX(i) : i;
                  v.fromBufferAttribute(posAttr, vi).applyMatrix4(worldMat);
                  posOut[i * 3] = v.x;
                  posOut[i * 3 + 1] = v.y;
                  posOut[i * 3 + 2] = v.z;
                  if (normAttr) {
                    n.fromBufferAttribute(normAttr, vi).applyMatrix3(normalMat).normalize();
                    normOut[i * 3] = n.x;
                    normOut[i * 3 + 1] = n.y;
                    normOut[i * 3 + 2] = n.z;
                  }
                  if (uvAttr) {
                    uvOut[i * 2] = uvAttr.getX(vi);
                    uvOut[i * 2 + 1] = uvAttr.getY(vi);
                  }
                }
                const out = new THREE.BufferGeometry();
                out.setAttribute("position", new THREE.BufferAttribute(posOut, 3));
                if (normAttr) out.setAttribute("normal", new THREE.BufferAttribute(normOut, 3));
                else out.computeVertexNormals();
                out.setAttribute("uv", new THREE.BufferAttribute(uvOut, 2));
                return out;
              };
              const bySig = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[] }>();
              obj.traverse((c) => {
                const m = c as THREE.Mesh;
                if (!m.isMesh || !m.geometry) return;
                const mat = Array.isArray(m.material) ? m.material[0]! : m.material;
                if (!mat) return;
                const std = mat as THREE.MeshStandardMaterial;
                const sig = std.map
                  ? `tex:${std.map.uuid}:${std.color?.getHexString() ?? "fff"}`
                  : `col:${std.color?.getHexString() ?? "888"}:${Math.round((std.roughness ?? 0.5) * 10)}:${Math.round((std.metalness ?? 0) * 10)}`;
                const g = toCleanFloat32Geo(m.geometry, m.matrixWorld);
                if (!g) return;
                let entry = bySig.get(sig);
                if (!entry) {
                  entry = { mat, geos: [] };
                  bySig.set(sig, entry);
                }
                entry.geos.push(g);
              });
              const wrap = new THREE.Group();
              let mergedCount = 0;
              for (const entry of bySig.values()) {
                const merged = mergeGeometries(entry.geos, false);
                if (merged) {
                  for (const g of entry.geos) g.dispose();
                  const mesh = new THREE.Mesh(merged, entry.mat);
                  mesh.castShadow = false;
                  mesh.receiveShadow = true;
                  wrap.add(mesh);
                  mergedCount++;
                } else {
                  // Never silently drop machinery meshes if merge fails!
                  for (const g of entry.geos) {
                    const mesh = new THREE.Mesh(g, entry.mat);
                    mesh.castShadow = false;
                    mesh.receiveShadow = true;
                    wrap.add(mesh);
                    mergedCount++;
                  }
                }
              }
              if (mergedCount === 0) {
                obj.traverse((c) => {
                  if ((c as THREE.Mesh).isMesh) {
                    c.castShadow = false;
                    c.receiveShadow = true;
                  }
                });
                wrap.add(obj);
              }
              resolve([key, wrap]);
            },
            undefined,
            () => resolve([key, null]),
          );
        }),
    ),
  ).then((entries) => {
    const out: Partial<Record<keyof typeof MACHINERY_URLS, THREE.Object3D>> = {};
    for (const [k, v] of entries) {
      if (v) out[k] = v;
    }
    return out;
  });
  return cachedMachineryPromise;
}

function makeHoardingTexture(
  title: string,
  subtitle: string,
  topColor: string,
  accentColor: string,
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext("2d")!;
  // Crisp Shenzhen blue-white or red-white municipal hoarding
  ctx.fillStyle = "#f4f7fb";
  ctx.fillRect(0, 0, 512, 192);
  ctx.fillStyle = topColor;
  ctx.fillRect(0, 0, 512, 54);
  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 54, 512, 10);
  // Diagonal hazard stripe at bottom
  ctx.fillStyle = "#1e293b";
  ctx.fillRect(0, 166, 512, 26);
  ctx.fillStyle = "#facc15";
  for (let x = -20; x < 540; x += 36) {
    ctx.beginPath();
    ctx.moveTo(x, 192);
    ctx.lineTo(x + 18, 192);
    ctx.lineTo(x + 30, 166);
    ctx.lineTo(x + 12, 166);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 28px 'PingFang SC', 'Microsoft YaHei', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(title, 256, 38);
  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 24px 'PingFang SC', 'Microsoft YaHei', sans-serif";
  ctx.fillText(subtitle, 256, 112);
  ctx.fillStyle = "#475569";
  ctx.font = "16px 'PingFang SC', 'Microsoft YaHei', sans-serif";
  ctx.fillText("大湾区城市建设工程 · 文明施工 安全第一", 256, 146);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function stageLabelFor(kind: ConstructionKind, progress: number): string {
  if (progress >= 100) {
    if (kind === "shop_reno") return "✨ 焕新开业";
    if (kind === "demolition") return "✅ 净地移交";
    return "✅ 竣工通车/交付";
  }
  if (kind === "metro_road") {
    return progress < 35 ? "管线迁改" : progress < 70 ? "盾构/路基施工" : "沥青摊铺恢复";
  }
  if (kind === "shop_reno") {
    return progress < 40 ? "水电拆除" : progress < 75 ? "门头木作" : "软装收尾";
  }
  if (kind === "building_build") {
    return progress < 30 ? "基坑桩基" : progress < 65 ? "主体结构攀升" : "玻璃幕墙封顶";
  }
  return progress < 35 ? "围挡清场" : progress < 70 ? "机械破拆" : "渣土清运";
}

export function createConstructionZonesSystem(
  scene: THREE.Scene,
  groundHeightAt: (x: number, z: number) => number,
  isParcelBlocked?: (x: number, z: number, radius: number) => boolean,
): ConstructionZonesSystem {
  const root = new THREE.Group();
  root.name = "world2-construction-zones";
  scene.add(root);

  // Shared materials
  const metroTex = makeHoardingTexture("深圳地铁 · 市政修路施工", "前方车道收窄 请减速绕行", "#0369a1", "#38bdf8");
  const renoTex = makeHoardingTexture("旺铺升级改造 · 装修施工", "全新湾区品质空间 敬请期待", "#0f766e", "#2dd4bf");
  const buildTex = makeHoardingTexture("湾区重点建设工程", "高楼主体施工 塔吊作业区", "#1d4ed8", "#facc15");
  const demoTex = makeHoardingTexture("城中村城市更新 · 拆迁作业", "重型机械破拆 闲人禁止入内", "#b91c1c", "#f97316");

  const hoardingMats: Record<ConstructionKind, THREE.MeshStandardMaterial> = {
    metro_road: new THREE.MeshStandardMaterial({ map: metroTex, roughness: 0.55, metalness: 0.1 }),
    shop_reno: new THREE.MeshStandardMaterial({ map: renoTex, roughness: 0.55, metalness: 0.08 }),
    building_build: new THREE.MeshStandardMaterial({ map: buildTex, roughness: 0.55, metalness: 0.1 }),
    demolition: new THREE.MeshStandardMaterial({ map: demoTex, roughness: 0.6, metalness: 0.08 }),
  };

  const coneMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45, emissive: 0x7c2d12, emissiveIntensity: 0.18 });
  const beaconMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b, emissiveIntensity: 1.6, roughness: 0.2 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.72, roughness: 0.35 });
  const craneYellowMat = new THREE.MeshStandardMaterial({ color: 0xeab308, metalness: 0.35, roughness: 0.42 });
  const greenMeshMat = new THREE.MeshStandardMaterial({
    color: 0x15803d,
    roughness: 0.9,
    transparent: true,
    opacity: 0.52,
    side: THREE.DoubleSide,
  });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.88, metalness: 0.05 });
  const rubbleMat = new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.94, metalness: 0.02 });
  const dustMat = new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 1.0, transparent: true, opacity: 0.38, depthWrite: false });

  const coneGeo = new THREE.ConeGeometry(0.22, 0.68, 8);
  coneGeo.translate(0, 0.34, 0);
  const beaconGeo = new THREE.SphereGeometry(0.16, 8, 6);
  const dustGeo = new THREE.DodecahedronGeometry(0.95, 1);

  const sites: InternalSite[] = [];
  let initializedCity = "";
  let machineryLoaded = false;
  let machineryTemplates: Partial<Record<keyof typeof MACHINERY_URLS, THREE.Object3D>> = {};
  let elapsed = 0;

  const attachMachineryToSites = () => {
    for (const s of sites) {
      if (s.kind === "metro_road" && !s.excavatorRoot && machineryTemplates.excavator) {
        const exc = machineryTemplates.excavator.clone(true);
        exc.position.set(-s.halfW * 0.25, 0, -1.2);
        s.group.add(exc);
        s.excavatorRoot = exc;
        s.machineryNodes.push(exc);
        if (machineryTemplates.truck) {
          const trk = machineryTemplates.truck.clone(true);
          trk.position.set(s.halfW * 0.25, 0, 3.2);
          trk.rotation.y = Math.PI * 0.5;
          s.group.add(trk);
          s.machineryNodes.push(trk);
        }
      } else if (s.kind === "demolition" && !s.bulldozerRoot && machineryTemplates.bulldozer) {
        const doz = machineryTemplates.bulldozer.clone(true);
        doz.position.set(-s.halfW * 0.35, 0, 2.4);
        doz.rotation.y = 0.35;
        s.group.add(doz);
        s.bulldozerRoot = doz;
        s.machineryNodes.push(doz);
        if (machineryTemplates.excavator) {
          const exc = machineryTemplates.excavator.clone(true);
          exc.position.set(s.halfW * 0.32, 0, -2.1);
          exc.rotation.y = -0.8;
          s.group.add(exc);
          s.excavatorRoot = exc;
          s.machineryNodes.push(exc);
        }
      } else if (s.kind === "building_build" && !s.excavatorRoot && machineryTemplates.truck) {
        const trk = machineryTemplates.truck.clone(true);
        trk.position.set(-s.halfW * 0.42, 0, s.halfL * 0.45);
        trk.rotation.y = Math.PI * 0.25;
        s.group.add(trk);
        s.excavatorRoot = trk;
        s.machineryNodes.push(trk);
      }
    }
  };

  void loadMachineryTemplates().then((tpls) => {
    machineryTemplates = tpls;
    machineryLoaded = true;
    attachMachineryToSites();
  });

  const buildSiteMesh = (
    id: string,
    kind: ConstructionKind,
    name: string,
    subtitle: string,
    x: number,
    z: number,
    yaw: number,
    halfW: number,
    halfL: number,
    initialProgress: number,
  ): InternalSite => {
    const group = new THREE.Group();
    const gy = groundHeightAt(x, z);
    group.position.set(x, gy, z);
    group.rotation.y = yaw;
    root.add(group);

    const beacons: THREE.Mesh[] = [];
    const dustPuffs: InternalSite["dustPuffs"] = [];
    const hMat = hoardingMats[kind];
    const wallH = kind === "shop_reno" ? 2.1 : 2.35;

    // 4-sided perimeter hoarding (leaving a 3.6m vehicle access gate on +Z)
    const addWall = (w: number, px: number, pz: number, ry: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, 0.14), hMat);
      m.position.set(px, wallH * 0.5, pz);
      m.rotation.y = ry;
      m.castShadow = false;
      m.receiveShadow = true;
      group.add(m);
    };
    addWall(halfW * 2, 0, -halfL, 0);
    addWall(halfL * 2, -halfW, 0, Math.PI * 0.5);
    addWall(halfL * 2, halfW, 0, Math.PI * 0.5);
    if (halfW > 3.2) {
      const segW = halfW - 1.9;
      addWall(segW, -(1.9 + segW * 0.5), halfL, 0);
      addWall(segW, 1.9 + segW * 0.5, halfL, 0);
    }

    // Corner warning cones + flashing amber beacons (no primitive cylinder "dummy" worker meshes!)
    const corners: [number, number][] = [
      [-halfW - 0.55, -halfL - 0.55],
      [halfW + 0.55, -halfL - 0.55],
      [-halfW - 0.55, halfL + 0.55],
      [halfW + 0.55, halfL + 0.55],
    ];
    for (const [cx, cz] of corners) {
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.set(cx, 0, cz);
      group.add(cone);

      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, wallH + 0.35, 6), steelMat);
      post.position.set(cx * 0.94, (wallH + 0.35) * 0.5, cz * 0.94);
      group.add(post);

      const beacon = new THREE.Mesh(beaconGeo, beaconMat.clone());
      beacon.position.set(cx * 0.94, wallH + 0.45, cz * 0.94);
      group.add(beacon);
      beacons.push(beacon);
    }

    let craneJib: THREE.Object3D | undefined;
    let risingCore: THREE.Mesh | undefined;
    let demolishBlock: THREE.Mesh | undefined;
    let scaffoldGroup: THREE.Group | undefined;
    let completedShopGroup: THREE.Group | undefined;

    if (kind === "metro_road") {
      // Excavated asphalt pit + steel trench plates
      const pit = new THREE.Mesh(
        new THREE.BoxGeometry(halfW * 1.35, 0.16, halfL * 1.2),
        new THREE.MeshStandardMaterial({ color: 0x3f372e, roughness: 0.96 }),
      );
      pit.position.set(0, 0.04, -0.5);
      group.add(pit);
      // Extra row of cones tapering traffic smoothly
      for (let i = 1; i <= 4; i++) {
        const cone = new THREE.Mesh(coneGeo, coneMat);
        cone.position.set(-halfW - 0.6 + i * 0.45, 0, halfL + 1.2 + i * 2.1);
        group.add(cone);
      }
    } else if (kind === "shop_reno") {
      scaffoldGroup = new THREE.Group();
      const sW = halfW * 1.65;
      const sH = 5.4;
      const sD = halfL * 1.45;
      // Steel tubular frame + green dust safety netting
      const net = new THREE.Mesh(new THREE.BoxGeometry(sW, sH, sD), greenMeshMat);
      net.position.set(0, sH * 0.5, 0);
      scaffoldGroup.add(net);
      for (const sx of [-sW * 0.5, 0, sW * 0.5]) {
        for (const sz of [-sD * 0.5, sD * 0.5]) {
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, sH + 0.4, 6), steelMat);
          pole.position.set(sx, sH * 0.5, sz);
          scaffoldGroup.add(pole);
        }
      }
      group.add(scaffoldGroup);

      // Newly opened modern café/shopfront shown when progress reaches 100%
      completedShopGroup = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(sW * 0.94, 4.4, sD * 0.88),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.42 }),
      );
      body.position.set(0, 2.2, 0);
      const glass = new THREE.Mesh(
        new THREE.BoxGeometry(sW * 0.78, 2.8, 0.12),
        new THREE.MeshPhysicalMaterial({ color: 0xbae6fd, emissive: 0xfef08a, emissiveIntensity: 0.35, roughness: 0.12, metalness: 0.2 }),
      );
      glass.position.set(0, 1.5, sD * 0.44 + 0.04);
      const sign = new THREE.Mesh(
        new THREE.BoxGeometry(sW * 0.86, 0.85, 0.22),
        new THREE.MeshStandardMaterial({ color: 0x0f766e, emissive: 0x14b8a6, emissiveIntensity: 0.7 }),
      );
      sign.position.set(0, 3.65, sD * 0.45 + 0.08);
      completedShopGroup.add(body, glass, sign);
      completedShopGroup.visible = initialProgress >= 100;
      group.add(completedShopGroup);
    } else if (kind === "building_build") {
      // Rising concrete & curtain-wall tower core
      risingCore = new THREE.Mesh(new THREE.BoxGeometry(halfW * 1.15, 22, halfL * 1.05), concreteMat);
      risingCore.position.set(0, 11, -1.0);
      risingCore.castShadow = true;
      risingCore.receiveShadow = true;
      group.add(risingCore);

      // Green safety netting wrap around upper floors
      const wrap = new THREE.Mesh(new THREE.BoxGeometry(halfW * 1.24, 9, halfL * 1.14), greenMeshMat);
      wrap.position.set(0, 8, -1.0);
      group.add(wrap);

      // Iconic yellow tower crane
      const mast = new THREE.Mesh(new THREE.BoxGeometry(1.15, 34, 1.15), craneYellowMat);
      mast.position.set(halfW * 0.58, 17, -halfL * 0.45);
      group.add(mast);

      const jibPivot = new THREE.Group();
      jibPivot.position.set(halfW * 0.58, 33.6, -halfL * 0.45);
      const jibArm = new THREE.Mesh(new THREE.BoxGeometry(26, 1.1, 1.1), craneYellowMat);
      jibArm.position.set(7.5, 0, 0);
      const counter = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.8, 1.8), concreteMat);
      counter.position.set(-5.8, -0.2, 0);
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 11, 6), steelMat);
      cable.position.set(13, -5.5, 0);
      jibPivot.add(jibArm, counter, cable);
      group.add(jibPivot);
      craneJib = jibPivot;
    } else if (kind === "demolition") {
      // Partially demolished urban-village concrete structure + rubble mounds + rising dust
      demolishBlock = new THREE.Mesh(new THREE.BoxGeometry(halfW * 1.05, 9.5, halfL * 0.85), concreteMat);
      demolishBlock.position.set(0, 4.75, -1.5);
      demolishBlock.castShadow = true;
      group.add(demolishBlock);

      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const rubble = new THREE.Mesh(new THREE.DodecahedronGeometry(1.1 + (i % 3) * 0.45, 0), rubbleMat);
        rubble.scale.set(1.4, 0.55, 1.2);
        rubble.position.set(Math.cos(ang) * (halfW * 0.45), 0.35, Math.sin(ang) * (halfL * 0.4));
        group.add(rubble);
      }
      for (let i = 0; i < 6; i++) {
        const puff = new THREE.Mesh(dustGeo, dustMat.clone());
        const bx = (i - 2.5) * 1.9;
        const bz = ((i % 2) - 0.5) * 2.4;
        puff.position.set(bx, 1.2, bz);
        group.add(puff);
        dustPuffs.push({ mesh: puff, phase: i * 1.1, baseX: bx, baseZ: bz });
      }
    }

    const site: InternalSite = {
      id,
      kind,
      name,
      subtitle,
      x,
      z,
      yaw,
      halfW,
      halfL,
      progress: initialProgress,
      invested: false,
      payoutClaimed: false,
      group,
      craneJib,
      machineryNodes: [],
      beacons,
      dustPuffs,
      risingCore,
      demolishBlock,
      scaffoldGroup,
      completedShopGroup,
      lastWarnAt: -Infinity,
    };
    return site;
  };

  const syncSiteVisualStage = (s: InternalSite) => {
    const p = Math.max(0, Math.min(100, s.progress)) / 100;
    if (s.risingCore) {
      const hScale = 0.22 + p * 1.15;
      s.risingCore.scale.y = hScale;
      s.risingCore.position.y = 11 * hScale;
    }
    if (s.demolishBlock) {
      const rem = Math.max(0.06, 1 - p * 0.94);
      s.demolishBlock.scale.y = rem;
      s.demolishBlock.position.y = 4.75 * rem;
      s.demolishBlock.visible = p < 0.98;
    }
    if (s.scaffoldGroup && s.completedShopGroup) {
      const done = p >= 1;
      s.scaffoldGroup.visible = !done;
      s.completedShopGroup.visible = done;
    }
  };

  // Keep ALL scenic theme parks, waterfront parks, mountains, and 11-city scenic landmarks 100% clean —
  // never spawn urban-village demolition or road-repair barriers inside any scenic zone!
  const SCENIC_EXCLUSION_ZONES: ReadonlyArray<[number, number, number]> = [
    [-7487, 269, 420],    // 宝安欢乐港湾 · 湾区之光摩天轮
    [2952, 792, 380],     // 深圳欢乐谷
    [1831, 1297, 520],    // 世界之窗 & 华侨城景区
    [-51, 3073, 380],     // 深圳湾公园观海栈道
    [11001, -526, 650],   // 莲花山公园
    [26967, -3040, 1250], // 梧桐山风景区
    [9256, 26069, 520],   // 香港迪士尼乐园
    [-42646, 40872, 340], // 澳门旅游塔滨海区
  ];
  const isInsideScenicPark = (x: number, z: number): boolean => {
    if (x >= 1380 && x <= 2340 && z >= 520 && z <= 1780) return true;
    for (const [sx, sz, r] of SCENIC_EXCLUSION_ZONES) {
      if ((x - sx) ** 2 + (z - sz) ** 2 <= r * r) return true;
    }
    for (const lm of GBA_ICONIC_PACK70_SITES) {
      if (lm.kind === "attraction" || lm.kind === "historic" || /公园|景区|广场|海湾|港湾|乐园|山|塔|博物馆/.test(lm.name)) {
        if ((x - lm.x) ** 2 + (z - lm.z) ** 2 <= 180 * 180) return true;
      }
    }
    return false;
  };

  const spawnSitesForCity = (cityId: string, playerPos: { x: number; z: number }, roads: ReadonlyArray<SliceRoad>) => {
    for (const s of sites) root.remove(s.group);
    sites.length = 0;

    if (isInsideScenicPark(playerPos.x, playerPos.z)) return;

    const regionKey = (cityId in GBA_11_CITY_PROJECTS ? cityId : "sz") as WorldRegionId;
    const blueprints = GBA_11_CITY_PROJECTS[regionKey];
    const savedStore = loadGba11ConstructionStore();

    for (const bp of blueprints) {
      const id = `${regionKey}-${bp.kind}`;
      const saved = savedStore[id];
      let sx = playerPos.x + bp.offsetX;
      let sz = playerPos.z + bp.offsetZ;
      if (isInsideScenicPark(sx, sz)) continue;
      let yaw = 0;

      // Snap road/metro & shop-reno sites cleanly alongside an actual OSM street curb if available
      if (roads.length > 0 && (bp.kind === "metro_road" || bp.kind === "shop_reno")) {
        let bestDist = Infinity;
        for (const r of roads) {
          if ((r.layer ?? 0) !== 0 || r.bridge || r.points.length < 2) continue;
          if (/footway|steps|path|cycleway|motorway/i.test(r.kind)) continue;
          for (let i = 0; i < r.points.length - 1; i++) {
            const a = r.points[i]!;
            const b = r.points[i + 1]!;
            const mx = (a[0] + b[0]) * 0.5;
            const mz = (a[1] + b[1]) * 0.5;
            const d = Math.hypot(mx - sx, mz - sz);
            if (d < bestDist && d < 65) {
              const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
              if (segLen < 12) continue;
              bestDist = d;
              const ux = (b[0] - a[0]) / segLen;
              const uz = (b[1] - a[1]) / segLen;
              const nx = -uz;
              const nz = ux;
              // Place metro_road enclosure cleanly on the roadside shoulder (never blocking the active lane!)
              const sideOffset = bp.kind === "metro_road" ? 7.8 : 9.6;
              sx = mx + nx * sideOffset;
              sz = mz + nz * sideOffset;
              yaw = Math.atan2(ux, uz);
            }
          }
        }
      }

      // Ensure the construction parcel NEVER spawns on top of an existing OSM building!
      if (isParcelBlocked) {
        const pad = Math.max(bp.halfW, bp.halfL) + 2.5;
        if (isParcelBlocked(sx, sz, pad)) {
          let found = false;
          for (let ring = 12; ring <= 120 && !found; ring += 12) {
            for (let a = 0; a < 12; a++) {
              const ang = (a / 12) * Math.PI * 2;
              const cx = sx + Math.cos(ang) * ring;
              const cz = sz + Math.sin(ang) * ring;
              if (!isParcelBlocked(cx, cz, pad)) {
                sx = cx;
                sz = cz;
                found = true;
                break;
              }
            }
          }
        }
      }

      const site = buildSiteMesh(
        id,
        bp.kind,
        bp.name,
        bp.subtitle,
        sx,
        sz,
        yaw,
        bp.halfW,
        bp.halfL,
        saved?.progress ?? bp.initialProgress,
      );
      site.invested = Boolean(saved?.invested);
      site.payoutClaimed = Boolean(saved?.payoutClaimed);
      syncSiteVisualStage(site);
      sites.push(site);
    }

    if (machineryLoaded) attachMachineryToSites();
  };

  const CONSTRUCTION_ZONES_ENABLED = false;

  return {
    update(dt, playerPos, roads, cityId, visible) {
      // Road construction hoardings disabled per user request so all streets & alleys stay unobstructed.
      if (!CONSTRUCTION_ZONES_ENABLED) {
        root.visible = false;
        return {};
      }
      root.visible = visible;
      if (!visible) return {};
      if (cityId !== initializedCity || sites.length === 0) {
        initializedCity = cityId;
        spawnSitesForCity(cityId, playerPos, roads);
      }

      elapsed += dt;
      const now = performance.now();
      let warningToast: string | undefined;
      let completedToast: string | undefined;
      let dividendEarned = 0;

      for (const s of sites) {
        const dist = Math.hypot(s.x - playerPos.x, s.z - playerPos.z);
        s.group.visible = dist < CULL_RADIUS_M && !isInsideScenicPark(s.x, s.z);
        const showMachinery = dist < 82;
        for (const mNode of s.machineryNodes) {
          mNode.visible = showMachinery;
        }

        // Passive slow urban evolution (approx +1% every 18s while active)
        if (s.progress < 100) {
          const prev = s.progress;
          s.progress = Math.min(100, s.progress + dt * 0.055);
          if (Math.floor(s.progress) !== Math.floor(prev)) {
            syncSiteVisualStage(s);
          }
          if (s.progress >= 100 && prev < 100) {
            completedToast = `🏗️ 「${s.name}」已竣工验收！`;
            if (s.invested && !s.payoutClaimed) {
              s.payoutClaimed = true;
              dividendEarned += 4800;
              completedToast = `🎉 「${s.name}」竣工开业！你的旧改/旺铺入股分红 ¥4,800 已到账`;
            }
          }
        }

        if (!s.group.visible) continue;

        // Animate beacons
        const blink = Math.sin(elapsed * 5.2 + s.x) > 0 ? 1.8 : 0.15;
        for (const b of s.beacons) {
          (b.material as THREE.MeshStandardMaterial).emissiveIntensity = blink;
        }
        // Animate tower crane jib
        if (s.craneJib && s.progress < 100) {
          s.craneJib.rotation.y = Math.sin(elapsed * 0.22) * 0.85;
        }
        // Animate excavator cab oscillation
        if (s.excavatorRoot && s.progress < 100) {
          s.excavatorRoot.rotation.y = Math.sin(elapsed * 0.75) * 0.45;
        }
        // Animate bulldozer micro-push
        if (s.bulldozerRoot && s.progress < 100) {
          s.bulldozerRoot.position.z = 2.4 + Math.sin(elapsed * 0.9) * 0.85;
        }
        // Animate demolition dust puffs
        for (const p of s.dustPuffs) {
          if (s.progress >= 100) {
            p.mesh.visible = false;
            continue;
          }
          p.mesh.visible = true;
          const t = (elapsed * 0.42 + p.phase) % 1;
          p.mesh.position.set(p.baseX + Math.sin(t * 6) * 0.4, 0.7 + t * 4.4, p.baseZ);
          const sc = 0.65 + t * 1.45;
          p.mesh.scale.setScalar(sc);
          (p.mesh.material as THREE.MeshStandardMaterial).opacity = (1 - t) * 0.36;
        }

        // Foreman safety warning if player steps inside active heavy-machinery perimeter
        if (s.progress < 100 && dist < Math.min(s.halfW, s.halfL) + 1.2 && now - s.lastWarnAt > 12_000) {
          s.lastWarnAt = now;
          warningToast = `👷 工地安全员：前方「${s.name}」正在施工，请注意安全或参与工程兼职！`;
        }
      }

      return { warningToast, completedToast, dividendEarned: dividendEarned || undefined };
    },

    isBlocked(x, z, radius = 1.6) {
      for (const s of sites) {
        if (s.progress >= 100 && s.kind === "metro_road") continue; // road reopens when done!
        const dx = x - s.x;
        const dz = z - s.z;
        const cos = Math.cos(-s.yaw);
        const sin = Math.sin(-s.yaw);
        const lx = dx * cos - dz * sin;
        const lz = dx * sin + dz * cos;
        if (Math.abs(lx) <= s.halfW + radius && Math.abs(lz) <= s.halfL + radius) {
          return true;
        }
      }
      return false;
    },

    forEachActiveSite(cb) {
      for (const s of sites) {
        if (s.progress >= 100) continue;
        cb(s.x, s.z, s.halfW, s.halfL);
      }
    },

    getSites(playerPos) {
      return sites.map((s) => ({
        id: s.id,
        kind: s.kind,
        name: s.name,
        subtitle: s.subtitle,
        x: s.x,
        z: s.z,
        yaw: s.yaw,
        halfW: s.halfW,
        halfL: s.halfL,
        progress: Math.round(s.progress),
        stageLabel: stageLabelFor(s.kind, s.progress),
        invested: s.invested,
        payoutClaimed: s.payoutClaimed,
        distanceM: Math.round(Math.hypot(s.x - playerPos.x, s.z - playerPos.z)),
      }));
    },

    advanceSite(siteId, deltaPct) {
      const s = sites.find((item) => item.id === siteId);
      if (!s) return { progress: 0, completedNow: false, dividend: 0 };
      const prev = s.progress;
      s.progress = Math.min(100, s.progress + deltaPct);
      syncSiteVisualStage(s);
      const completedNow = prev < 100 && s.progress >= 100;
      let dividend = 0;
      if (completedNow && s.invested && !s.payoutClaimed) {
        s.payoutClaimed = true;
        dividend = 4800;
      }
      saveGba11ConstructionSite(s.id, {
        progress: Math.round(s.progress),
        invested: s.invested,
        payoutClaimed: s.payoutClaimed,
      });
      return { progress: Math.round(s.progress), completedNow, dividend };
    },

    investInSite(siteId) {
      const s = sites.find((item) => item.id === siteId);
      if (!s || s.invested || s.progress >= 100) return false;
      s.invested = true;
      saveGba11ConstructionSite(s.id, {
        progress: Math.round(s.progress),
        invested: s.invested,
        payoutClaimed: s.payoutClaimed,
      });
      return true;
    },

    dispose() {
      scene.remove(root);
      metroTex.dispose();
      renoTex.dispose();
      buildTex.dispose();
      demoTex.dispose();
      coneGeo.dispose();
      beaconGeo.dispose();
      dustGeo.dispose();
      for (const m of Object.values(hoardingMats)) m.dispose();
      coneMat.dispose();
      beaconMat.dispose();
      steelMat.dispose();
      craneYellowMat.dispose();
      greenMeshMat.dispose();
      concreteMat.dispose();
      rubbleMat.dispose();
      dustMat.dispose();
    },
  };
}
