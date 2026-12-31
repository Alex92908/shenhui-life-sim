import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { bindRideHand, mixamoBone, type CharacterActor, type CharacterRig } from "../gameplay/character";
import { loadRailAsset, instantiateRailAsset } from "./railAssets";
import type { TransitLineStyle } from "../data/gbaTransitLivery";
import { alignRideSeat } from "../gameplay/rideContacts";
import { stepRailCabin } from "../gameplay/railCabinWalk";
import { railContacts, nearestRailContact, railApproach, sampleRailPath, railCarIndex, RAIL_CAR_LENGTH, RAIL_ACTION_LABELS, type RailCabinAction, type RailContact } from "../gameplay/railCabinActivities";

function makeCanvasTexture(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeat?: [number, number],
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  return tex;
}

function makeTerrazzoTexture(baseHex: string, speckA: string, speckB: string, repX = 4, repY = 16) {
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(15,23,42,0.08)";
    ctx.lineWidth = 2;
    for (let i = 0; i < w; i += 64) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(w, i); ctx.stroke();
    }
    for (let i = 0; i < 420; i++) {
      const x = (Math.sin(i * 12.9898) * 43758.5453 % 1 + 1) % 1 * w;
      const y = (Math.sin(i * 78.233) * 43758.5453 % 1 + 1) % 1 * h;
      ctx.fillStyle = i % 2 === 0 ? speckA : speckB;
      ctx.fillRect(x, y, 2.2, 2.2);
    }
  }, [repX, repY]);
}

function makeRouteStripTexture(fromName: string, toName: string, isHsr: boolean, style: TransitLineStyle, routeStops?: readonly string[]) {
  return makeCanvasTexture(1024, 144, (ctx, w, h) => {
    ctx.fillStyle = isHsr ? "#0b192c" : "#071b24";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = style.color;
    ctx.fillRect(0, 0, w, 14);
    ctx.fillStyle = isHsr ? "#f59e0b" : "#38bdf8";
    ctx.fillRect(0, h - 8, w, 8);
    // Line badge
    ctx.fillStyle = style.color;
    ctx.beginPath();
    ctx.roundRect(28, 30, 168, 56, 12);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 30px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(isHsr ? "CR400AF" : style.badge, 112, 58, 150);

    // Route progress dots
    const stops = (routeStops && routeStops.length >= 2 ? routeStops : [fromName, toName])
      .slice(0, 7).map((name) => name.replace(/站$/, ""));
    ctx.strokeStyle = style.color;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(260, 56);
    ctx.lineTo(940, 56);
    ctx.stroke();
    stops.forEach((label, idx) => {
      const sx = 270 + idx * 660 / Math.max(1, stops.length - 1);
      ctx.fillStyle = idx === stops.length - 1 ? "#facc15" : idx === 0 ? "#94a3b8" : "#22d3ee";
      ctx.beginPath();
      ctx.arc(sx, 56, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f8fafc";
      ctx.font = idx === stops.length - 1 ? "800 26px system-ui, sans-serif" : "600 23px system-ui, sans-serif";
      ctx.fillText(label, sx, 102, 210);
    });
  });
}

function makeStationSignTexture(name: string, isHsr: boolean) {
  return makeCanvasTexture(1024, 160, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    if (isHsr) {
      grad.addColorStop(0, "#0f172a");
      grad.addColorStop(1, "#1e3a8a");
    } else {
      grad.addColorStop(0, "#0b3b3c");
      grad.addColorStop(1, "#0f766e");
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = isHsr ? "#f59e0b" : "#2dd4bf";
    ctx.fillRect(0, h - 12, w, 12);
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 62px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const clean = name.replace(/站$/, "");
    ctx.fillText(`${clean}站  ${isHsr ? "高铁站台 · HSR PLATFORM" : "站台 · PLATFORM"}`, w / 2, 76, 960);
  });
}

export function createMetroRideScenes(
  scene: THREE.Scene,
  train: THREE.Group,
  names: readonly string[],
  rig?: CharacterRig,
  isHsr = false,
  style: TransitLineStyle = { badge: "1号线", color: "#00AB39", accent: "#FFFFFF", isHsr: false },
  routeStops?: readonly string[],
  crowdTime?: () => { day: number; hour: number },
  peopleRigs?: readonly CharacterRig[],
) {
  const local = new THREE.Group();
  const platform = new THREE.Group();
  platform.name = isHsr ? "高铁站台" : "地铁站台";
  const cabin = new THREE.Group();
  cabin.userData.sheltered = true;
  platform.userData.sheltered = true;
  cabin.name = isHsr ? "复兴号高铁车厢内景" : "地铁车厢内景";
  const route = new THREE.Group();
  route.name = isHsr ? "高铁高架专线轨道" : "地面及高架轨道";
  const underground = new THREE.Group();
  const canopy = new THREE.Group();
  platform.add(underground, canopy);
  local.add(platform, route);
  train.add(cabin);
  scene.add(local);

  const disposables: Array<{ dispose(): void }> = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => { disposables.push(g); return g; };
  const trackMat = <T extends THREE.Material>(m: T): T => { disposables.push(m); return m; };
  const trackTex = (t: THREE.CanvasTexture | null) => { if (t) disposables.push(t); return t; };

  const floorTex = trackTex(makeTerrazzoTexture("#cbd5e1", "rgba(15,23,42,0.12)", "rgba(255,255,255,0.45)", 3, 20));
  const cabinFloorTex = trackTex(makeTerrazzoTexture(isHsr ? "#1e293b" : "#94a3b8", "rgba(255,255,255,0.18)", "rgba(15,23,42,0.16)", 2, 10));
  const routeStripTex = trackTex(makeRouteStripTexture(names[0] ?? "出发", names[1] ?? "到达", isHsr, style, routeStops));

  const box = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const rounded = new Map<string, THREE.BufferGeometry>();
  const cyl = trackGeo(new THREE.CylinderGeometry(1, 1, 1, 14));
  const tileMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xdbe4ea, map: floorTex, roughness: 0.34, metalness: 0.08 }));
  const wallMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe6eef2, roughness: 0.42, metalness: 0.14 }));
  const darkAlloyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.55 }));
  const stainlessMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.22, metalness: 0.85 }));
  const railSteelMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.26, metalness: 0.88 }));
  const ballastMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3f4750, roughness: 0.92 }));
  const sleeperMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.85 }));
  const seatMat = trackMat(new THREE.MeshStandardMaterial({
    color: isHsr ? 0x365b90 : 0x28766f,
    map: trackTex(makeCanvasTexture(128, 128, (ctx, w, h) => {
      ctx.fillStyle = "#eeeeee"; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(60,70,85,0.13)"; ctx.lineWidth = 1;
      for (let i = 0; i < w; i += 4) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, h); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i + 2); ctx.lineTo(w, i + 2); ctx.stroke();
      }
    }, [4, 4])) ?? undefined,
    roughness: isHsr ? 0.68 : 0.36,
    metalness: isHsr ? 0.05 : 0.12,
  }));
  const headrestMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 }));
  const woodTrimMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x7c4a28, roughness: 0.44, metalness: 0.08 }));
  const cabinFloorMat = trackMat(new THREE.MeshStandardMaterial({
    color: isHsr ? 0x334155 : 0xcbd5e1,
    map: cabinFloorTex,
    roughness: isHsr ? 0.85 : 0.30,
    metalness: isHsr ? 0.0 : 0.10,
  }));
  const ledCoolMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: isHsr ? 0xfef3c7 : 0xe0f2fe,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  }));
  const ledAccentMat = trackMat(new THREE.MeshStandardMaterial({
    color: new THREE.Color(style.color),
    emissive: new THREE.Color(style.color),
    emissiveIntensity: 1.2,
    roughness: 0.25,
  }));
  const tactileMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.55 }));
  const glassMat = trackMat(new THREE.MeshPhysicalMaterial({
    color: 0xbae6fd,
    transparent: true,
    opacity: 0.34,
    roughness: 0.08,
    metalness: 0.15,
    clearcoat: 0.9,
    depthWrite: false,
  }));
  const routeStripMat = trackMat(new THREE.MeshBasicMaterial({ map: routeStripTex ?? undefined, color: routeStripTex ? 0xffffff : 0x0ea5e9 }));

  const signs: THREE.MeshBasicMaterial[] = [];
  names.forEach((name) => {
    const map = trackTex(makeStationSignTexture(name, isHsr));
    signs.push(trackMat(new THREE.MeshBasicMaterial({ map: map ?? undefined, color: map ? 0xffffff : 0x136359 })));
  });

  function block(group: THREE.Group, material: THREE.Material, x: number, y: number, z: number,
    sizeX: number, sizeY: number, sizeZ: number) {
    const mesh = new THREE.Mesh(box, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sizeX, sizeY, sizeZ);
    group.add(mesh);
    return mesh;
  }

  function pole(group: THREE.Group, material: THREE.Material, x: number, y: number, z: number,
    radius: number, height: number, rx = 0, rz = 0) {
    const mesh = new THREE.Mesh(cyl, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(radius, height, radius);
    mesh.rotation.set(rx, 0, rz);
    group.add(mesh);
    return mesh;
  }
  function upholstered(material: THREE.Material, x: number, y: number, z: number,
    w: number, h: number, d: number, radius: number) {
    const key = [w, h, d, radius].join(",");
    let geometry = rounded.get(key);
    if (!geometry) {
      geometry = trackGeo(new RoundedBoxGeometry(w, h, d, 3, radius));
      rounded.set(key, geometry);
    }
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    cabin.add(mesh);
    return mesh;
  }

  // ==================== 1. MODERN STATION PLATFORM (PSD + Ceiling Baffles + LED Signage) ====================
  block(platform, tileMat, 4.7, 0.55, 0, 6.4, 1.1, 56);
  block(platform, tactileMat, 1.72, 1.11, 0, 0.30, 0.03, 56);
  // Platform Screen Doors (PSD) glass wall + brushed stainless frames + glowing line strip
  for (let z = -24; z <= 24; z += 4.0) {
    block(platform, glassMat, 1.54, 2.35, z, 0.06, 2.45, 3.65);
    block(platform, stainlessMat, 1.54, 2.35, z + 1.92, 0.12, 2.55, 0.16);
  }
  block(platform, darkAlloyMat, 1.54, 3.75, 0, 0.18, 0.42, 54);
  block(platform, ledAccentMat, 1.64, 3.72, 0, 0.03, 0.10, 52);

  // Underground vault ceiling + recessed acoustic baffles
  block(underground, darkAlloyMat, 7.85, 4.3, 0, 0.28, 6.5, 56);
  block(underground, wallMat, 4.6, 5.42, 5.4, 6.8, 0.26, 44);
  block(underground, wallMat, 4.6, 6.72, -21.6, 6.8, 0.26, 11);
  block(underground, wallMat, 4.8, 3.2, -26.8, 6.4, 4.3, 0.28);
  for (let z = -22; z <= 24; z += 3.2) {
    block(underground, stainlessMat, 4.6, 5.22, z, 6.2, 0.14, 0.22);
  }
  // Elevated glass-and-steel canopy
  block(canopy, wallMat, 4.68, 5.32, 0, 6.4, 0.24, 52);
  block(canopy, glassMat, 7.75, 2.6, 0, 0.08, 3.0, 54);
  block(canopy, stainlessMat, 7.72, 1.15, 0, 0.16, 0.22, 54);
  block(canopy, darkAlloyMat, 3.1, -0.4, 0, 9.8, 0.74, 56);

  // Dual continuous LED light coves on platform ceiling
  block(platform, ledCoolMat, 3.2, 5.18, 0, 0.16, 0.06, 50);
  block(platform, ledCoolMat, 6.0, 5.18, 0, 0.16, 0.06, 50);
  // Track rails & sleepers alongside platform
  block(platform, railSteelMat, -0.72, 0.08, 0, 0.08, 0.14, 56);
  block(platform, railSteelMat, 0.72, 0.08, 0, 0.08, 0.14, 56);
  for (let z = -26; z <= 26; z += 1.6) {
    block(platform, sleeperMat, 0, 0.0, z, 2.1, 0.08, 0.24);
  }
  // Platform stairs with stainless handrails & safety nosings
  for (let i = 0; i < 17; i++) {
    const rise = (i + 1) * 0.22;
    block(platform, tileMat, 5.8, 1.08 + rise / 2, -13 - i * 0.3, 1.95, rise, 0.3);
    block(platform, tactileMat, 5.8, 1.09 + rise, -12.86 - i * 0.3, 1.92, 0.02, 0.04);
  }
  // Sculpted cylindrical structural columns with backlit accent rings
  for (const z of [-22, -4, 11, 25]) {
    pole(platform, stainlessMat, 6.85, 3.2, z, 0.26, 4.2);
    pole(platform, ledAccentMat, 6.85, 4.15, z, 0.28, 0.14);
  }
  const sign = block(platform, signs[0] ?? wallMat, 4.6, 4.1, -6.5, 4.8, 0.78, 0.10);
  const platLight = new THREE.PointLight(0xe0f7ff, 2.4, 28, 1.2);
  platLight.position.set(4.5, 4.6, -2);
  platform.add(platLight);

  // ==================== 2. ELEVATED VIADUCT / HSR BALLASTLESS TRACK (`route`) ====================
  block(route, darkAlloyMat, 0, -0.36, 0, 4.6, 0.68, 110);
  block(route, ballastMat, 0, -0.01, 0, 3.4, 0.08, 110);
  for (const side of [-1, 1]) {
    block(route, railSteelMat, side * 0.72, 0.09, 0, 0.09, 0.14, 110);
    // Translucent acoustic noise barrier wall with aluminum posts
    block(route, darkAlloyMat, side * 2.18, 0.22, 0, 0.22, 0.65, 110);
    block(route, glassMat, side * 2.18, 1.05, 0, 0.06, 1.15, 110);
  }
  // Instanced concrete sleepers & overhead catenary masts along elevated track
  const sleeperCount = 68;
  const sleepers = new THREE.InstancedMesh(box, sleeperMat, sleeperCount);
  const tmpM = new THREE.Object3D();
  for (let i = 0; i < sleeperCount; i++) {
    tmpM.position.set(0, 0.03, -52 + i * 1.55);
    tmpM.scale.set(2.25, 0.09, 0.24);
    tmpM.updateMatrix();
    sleepers.setMatrixAt(i, tmpM.matrix);
  }
  sleepers.instanceMatrix.needsUpdate = true;
  route.add(sleepers);
  for (let z = -42; z <= 42; z += 14) {
    pole(route, stainlessMat, -2.08, 2.8, z, 0.10, 5.4);
    pole(route, stainlessMat, 2.08, 2.8, z, 0.10, 5.4);
    block(route, stainlessMat, 0, 5.35, z, 4.4, 0.14, 0.14);
  }
  block(route, railSteelMat, 0, 5.15, 0, 0.03, 0.03, 110);

  // ==================== 3. HIGH-FIDELITY PBR CABIN INTERIOR (Metro vs Fuxing HSR) ====================
  block(cabin, cabinFloorMat, 0, 0.79, 0, 2.88, 0.16, 15.6);
  // Curved arched ceiling cove with indirect warm/cool LED lighting
  block(cabin, wallMat, 0, 3.16, 0, 2.35, 0.12, 15.6);
  for (const side of [-1, 1]) {
    const cove = block(cabin, wallMat, side * 1.24, 3.04, 0, 0.45, 0.12, 15.6);
    cove.rotation.z = side * -0.45;
    block(cabin, ledCoolMat, side * 0.84, 3.08, 0, 0.14, 0.035, 14.8);
  }
  // End bulkheads with glass gangway door & digital status screen
  for (const ez of [-7.68, 7.68]) {
    for (const side of [-1, 1]) block(cabin, isHsr ? woodTrimMat : wallMat, side * 0.99, 1.98, ez, 0.86, 2.36, 0.12);
    block(cabin, wallMat, 0, 2.94, ez, 1.14, 0.44, 0.12);
    // Open gangway between cars, with flexible side seals.
    for (const side of [-1, 1]) block(cabin, darkAlloyMat, side * 0.53, 1.92, ez, 0.06, 2.10, 0.18);
    block(cabin, stainlessMat, -0.56, 1.92, ez - Math.sign(ez) * 0.08, 0.07, 1.98, 0.06);
    block(cabin, stainlessMat, 0.56, 1.92, ez - Math.sign(ez) * 0.08, 0.07, 1.98, 0.06);
    // Overhead illuminated LED destination & speed banner
    block(cabin, routeStripMat, 0, 2.84, ez - Math.sign(ez) * 0.10, 1.95, 0.28, 0.04);
  }
  // Warm/cool interior cabin lighting so PBR surfaces gleam naturally
  const cabinLight1 = new THREE.PointLight(isHsr ? 0xfff7ed : 0xe0f2fe, 2.6, 14, 1.2);
  cabinLight1.position.set(0, 2.85, -3.2);
  const cabinLight2 = new THREE.PointLight(isHsr ? 0xfff7ed : 0xe0f2fe, 2.6, 14, 1.2);
  cabinLight2.position.set(0, 2.85, 3.2);
  cabin.add(cabinLight1, cabinLight2);

  for (const side of [-1, 1]) {
    const x = side * 1.40;
    // Lower side wall wainscot + upper window header
    block(cabin, isHsr ? woodTrimMat : wallMat, x, 1.24, side === 1 ? -0.825 : 0, 0.12, 0.88, side === 1 ? 13.95 : 15.6);
    block(cabin, wallMat, x, 2.88, 0, 0.12, 0.44, 15.6);
    block(cabin, stainlessMat, side * 1.32, 0.90, 0, 0.08, 0.10, 15.6);

    if (isHsr) {
      // === Fuxing CR400AF High-Speed Rail Interior: Overhead Luggage Racks + 2+2 Reclining Velvet Seats ===
      block(cabin, glassMat, side * 1.02, 2.58, 0, 0.62, 0.045, 14.6);
      block(cabin, stainlessMat, side * 0.72, 2.58, 0, 0.06, 0.06, 14.6);
      block(cabin, ledAccentMat, side * 1.32, 2.66, 0, 0.03, 0.03, 14.6);
      // Window mullions between panoramic HSR windows
      for (let wz = -6.0; wz <= 6.0; wz += 2.0) {
        block(cabin, wallMat, x, 2.16, wz, 0.13, 1.06, 0.36);
        if (!(side === 1 && wz === 6)) block(cabin, glassMat, x - side * 0.04, 2.16, wz + 1.0, 0.03, 0.98, 1.62);
      }
      // 2+2 Forward-facing sculpted reclining seats with white headrest covers & armrests
      for (let sz = -5.4; sz <= 5.4; sz += 1.35) {
        for (const pairOff of [0.64, 1.12]) {
          const sx = side * pairOff;
          upholstered(seatMat, sx, 1.18, sz, 0.44, 0.12, 0.48, 0.045);
          const back = upholstered(seatMat, sx, 1.62, sz - 0.22, 0.43, 0.76, 0.11, 0.05);
          back.rotation.x = -0.14;
          upholstered(headrestMat, sx, 1.92, sz - 0.25, 0.36, 0.22, 0.12, 0.05);
          block(cabin, darkAlloyMat, sx, 0.98, sz, 0.30, 0.28, 0.34); // pedestal
          upholstered(darkAlloyMat, sx + Math.sign(sx) * 0.22, 1.40, sz - 0.02, 0.055, 0.065, 0.40, 0.025);
        }
        // Shared center armrest
        block(cabin, darkAlloyMat, side * 0.88, 1.34, sz - 0.04, 0.06, 0.06, 0.40);
      }
    } else {
      // === Modern Shenzhen Metro Interior: Longitudinal Ergonomic Benches + Grab Poles + Dynamic LED Route Maps ===
      pole(cabin, stainlessMat, side * 0.74, 2.82, 0, 0.018, 14.8, Math.PI / 2, 0);
      for (const z of [-6.15, -2.05, 2.05, 6.15]) {
        if (side === 1 && z === 6.15) continue;
        // Flush sliding door pocket + dynamic LED route strip above door
        block(cabin, stainlessMat, x, 2.16, z + 1.35, 0.11, 1.18, 1.08);
        block(cabin, glassMat, x - side * 0.05, 2.18, z + 1.35, 0.03, 0.94, 0.88);
        block(cabin, routeStripMat, x - side * 0.08, 2.76, z + 1.35, 0.03, 0.22, 1.18);
        block(cabin, tactileMat, side * 1.28, 0.88, z + 1.35, 0.12, 0.02, 1.08);

        // Ergonomic contoured bench + glass windbreak partition at door edge
        block(cabin, seatMat, side * 1.10, 1.24, z, 0.52, 0.11, 2.28);
        const back = block(cabin, seatMat, side * 1.31, 1.54, z, 0.10, 0.54, 2.28);
        back.rotation.z = side * 0.12;
        block(cabin, stainlessMat, side * 1.12, 1.02, z, 0.44, 0.34, 2.22);
        block(cabin, glassMat, side * 1.08, 1.72, z + 1.16, 0.52, 0.95, 0.04);

        block(cabin, glassMat, side * 1.395, 2.18, z, 0.035, 0.91, 2.22);
        // Horizontal handrail along the bench edge.
        // Cylindrical vertical stainless grab poles + overhead hand-straps
        pole(cabin, stainlessMat, side * 0.74, 1.98, z + 1.75, 0.022, 2.28);
        for (const shift of [-0.62, 0.0, 0.62]) {
          pole(cabin, darkAlloyMat, side * 0.74, 2.70, z + shift, 0.008, 0.22);
          block(cabin, seatMat, side * 0.74, 2.57, z + shift, 0.026, 0.09, 0.11);
        }
      }
    }
  }

  if (isHsr) {
    for (const side of [-1, 1]) {
      pole(cabin, stainlessMat, side * 0.54, 1.96, 6.65, 0.025, 2.14);
      pole(cabin, stainlessMat, side * 0.54, 1.96, -6.65, 0.025, 2.14);
      pole(cabin, stainlessMat, side * 0.54, 1.48, 6.20, 0.025, 0.70, Math.PI / 2);
    }
  }
  const fallbackParts = [...cabin.children].filter((object) => object instanceof THREE.Mesh);
  fallbackParts.forEach((object) => { object.userData.railFallback = true; });
  // End vestibule: two sliding leaves open onto the platform at the stop.
  const doorLeaves = [-1, 1].map((side) => {
    const leaf = new THREE.Group();
    leaf.position.z = 6.65 + side * 0.345;
    cabin.add(leaf);
    block(leaf, wallMat, 1.40, 1.30, 0, 0.10, 0.82, 0.69);
    block(leaf, glassMat, 1.40, 2.15, 0, 0.075, 0.93, 0.60);
    for (const z of [-0.33, 0.33]) block(leaf, stainlessMat, 1.40, 1.92, z, 0.11, 2.06, 0.045);
    return { side, leaf };
  });
  block(cabin, stainlessMat, 1.40, 2.68, 6.65, 0.14, 0.12, 1.48);
  // Share geometry and materials between three connected cars.
  const adjacentCars = [-1, 1].map((index) => {
    const copy = cabin.clone(true);
    const lights: THREE.Object3D[] = [];
    copy.traverse((object) => { if (object instanceof THREE.Light) lights.push(object); });
    lights.forEach((light) => light.removeFromParent());
    copy.position.z = index * RAIL_CAR_LENGTH;
    return copy;
  });
  cabin.add(...adjacentCars);
  let disposed = false;
  const railInstances: ReturnType<typeof instantiateRailAsset>[] = [];
  const cabDrivers: CharacterActor[] = [];
  const cabs = adjacentCars.map((car, index) => {
    const cab = new THREE.Group();
    const direction = index === 0 ? -1 : 1;
    cab.position.z = direction * 7.74;
    cab.rotation.y = direction < 0 ? Math.PI : 0;
    car.add(cab);
    return cab;
  });
  void loadRailAsset("cab").then((template) => {
    if (disposed) return;
    for (const cab of cabs) {
      if (template) {
        const instance = instantiateRailAsset(template, style.color);
        cab.add(instance.object);
        railInstances.push(instance);
      } else {
        block(cab, wallMat, 0, 1.98, 0, 1.12, 2.22, 0.12);
      }
      if (rig) {
        const driver = rig.createActor({ faceSeed: "轨道列车司机", shirt: 0x254955, streetPedestrian: true });
        driver.group.name = "列车司机";
        cab.add(driver.group);
        driver.group.position.set(-0.40, 0.87, 0.76);
        driver.setFacing(0);
        driver.setState("sit");
        driver.update(0.16, () => alignRideSeat(driver.group, new THREE.Vector3(-0.40, 1.29 + 0.13 * driver.group.scale.y, 0.76)),
          { seatY: 1.29, floorY: 0.87, relativeToParent: true });
        cabDrivers.push(driver);
      }
    }
  });
  void loadRailAsset(isHsr ? "hsr" : "metro").then((template) => {
    if (!template || disposed) return;
    for (const car of [cabin, ...adjacentCars]) {
      // Hide the detailed fallback only after the Blender model is ready.
      for (const part of car.children) if (part.userData.railFallback) part.visible = false;
      const instance = instantiateRailAsset(template, style.color);
      car.add(instance.object);
      railInstances.push(instance);
    }
  });
  const contacts = railContacts(isHsr);
  const stopPlatform = new THREE.Group();
  cabin.add(stopPlatform);
  block(stopPlatform, tileMat, 3.20, 0.75, 0, 3.6, 0.22, 140);
  block(stopPlatform, tactileMat, 1.72, 0.872, 0, 0.22, 0.025, 140);
  block(stopPlatform, wallMat, 5.02, 2.36, 0, 0.14, 3.1, 140);
  block(stopPlatform, wallMat, 0, 3.95, 0, 10.2, .14, 140);
  block(stopPlatform, wallMat, -4, 1.55, 0, .14, 4.8, 140);
  for (let z=-66;z<70;z+=6) {
    block(stopPlatform, ledCoolMat, 2.75, 3.84, z, .22, .06, 4.8);
    block(stopPlatform, ledAccentMat, 4.93, 2.25, z, .025, .12, 6);
  }
  stopPlatform.visible = false;

  const offset = new THREE.Vector3();
  const _riderSeatTarget = new THREE.Vector3();
  const inspector = isHsr ? rig?.createActor({ faceSeed: "高铁乘务员", shirt: 0x1e3a8a }) : undefined;
  let inspectorClock = 0;
  if (inspector) {
    inspector.group.name = isHsr ? "高铁乘务员" : "地铁巡检员";
    inspector.setState("walk");
    cabin.add(inspector.group);
  }
  // Seated fellow passengers inside the moving metro/HSR cabin, aligned cleanly to real seat cushions
  const seatedSpecs: Array<{ x: number; z: number; seatY: number; yaw: number; shirt: number }> = isHsr
    ? [
        { x: -1.12, z: -2.70, seatY: 1.24, yaw: 0, shirt: 0x334155 },
        { x: 0.64, z: -1.35, seatY: 1.24, yaw: 0, shirt: 0x1d4ed8 },
        { x: -0.64, z: 0.0, seatY: 1.24, yaw: 0, shirt: 0x7c3aed },
        { x: 1.12, z: 1.35, seatY: 1.24, yaw: 0, shirt: 0x0f766e },
        { x: -1.12, z: 2.70, seatY: 1.24, yaw: 0, shirt: 0x9a3412 },
        { x: 0.64, z: 4.05, seatY: 1.24, yaw: 0, shirt: 0x374151 },
      ]
    : [
        { x: -1.04, z: -2.65, seatY: 1.295, yaw: Math.PI / 2, shirt: 0x334155 },
        { x: 1.04, z: -1.55, seatY: 1.295, yaw: -Math.PI / 2, shirt: 0x0f766e },
        { x: -1.04, z: 1.45, seatY: 1.295, yaw: Math.PI / 2, shirt: 0x1d4ed8 },
        { x: 1.04, z: 2.55, seatY: 1.295, yaw: -Math.PI / 2, shirt: 0x7c2d12 },
        { x: -1.04, z: 5.55, seatY: 1.295, yaw: Math.PI / 2, shirt: 0x4c1d95 },
        { x: 1.04, z: -2.45, seatY: 1.295, yaw: -Math.PI / 2, shirt: 0x374151 },
      ];
  if (!isHsr) {
    for (const offset of [-RAIL_CAR_LENGTH, 0, RAIL_CAR_LENGTH]) {
      for (const side of [-1, 1]) {
        for (const z of [-6.15, -2.05, 2.05]) {
          const candidate = { x: side * 1.04, z: offset + z, seatY: 1.295,
            yaw: -side * Math.PI / 2, shirt: [0x475569, 0x64748b, 0x78716c, 0x166534][seatedSpecs.length % 4]! };
          if (!seatedSpecs.some((s) => Math.abs(s.x - candidate.x) < 0.3 && Math.abs(s.z - candidate.z) < 0.65)) {
            seatedSpecs.push(candidate);
          }
        }
      }
    }
  }
  for (let i = contacts.length - 1; i >= 0; i--) {
    const c = contacts[i]!;
    if (c.action === "seat" && Math.abs(c.position.z) < 7 &&
      seatedSpecs.some((s) => Math.abs(s.x - c.position.x) < 0.45 && Math.abs(s.z - c.position.z) < 0.3)) contacts.splice(i, 1);
  }
  const passengerRig = (index: number) => peopleRigs?.length
    ? peopleRigs[index % peopleRigs.length]! : rig;
  const seatedRiders = rig
    ? seatedSpecs.map((spec, idx) => {
        const actor = passengerRig(idx)!.createActor({ faceSeed: `${isHsr ? "高铁" : "地铁"}乘客${idx + 1}`, shirt: spec.shirt, streetPedestrian: true });
        actor.group.name = `${isHsr ? "高铁" : "地铁"}就座乘客 ${idx + 1}`;
        actor.group.position.set(spec.x, 0.87, spec.z);
        actor.setFacing(spec.yaw);
        actor.setState("sit");
        if (idx % 4 === 1) actor.setReadingPhone?.(true);
        cabin.add(actor.group);
        return { actor, spec };
      })
    : [];
  const boarders = rig ? [0, 1].map((i) => {
    const actor = rig.createActor({ faceSeed: `到站上车乘客${i + 1}` });
    actor.group.name = `到站上车乘客 ${i + 1}`;
    cabin.add(actor.group);
    actor.group.visible = false;
    return actor;
  }) : [];
  // Standing passengers use the crowd rig and are created only when needed.
  const standing: Array<{ actor: CharacterActor; x: number; z: number; rank: number; enabled: boolean }> = [];
  const crowdSpots = [-4.9, 4.8, -1.5, 1.8, -3.2, 0.1, 3.5]
    .map((z, rank) => ({ x: rank % 2 ? -0.23 : 0.23, z }));
  for (let row = 0; row < 17; row++) {
    for (const side of [-1, 1]) {
      const spot = { x: side * 0.30, z: -5.65 + row * 0.70 + (side > 0 ? 0.30 : 0) };
      if (spot.z < 5.95 && !crowdSpots.some((s) => Math.hypot(s.x - spot.x, s.z - spot.z) < 0.55)) crowdSpots.push(spot);
    }
  }
  let crowdLevel = 0;
  let crowdOverride: number | null = null;
  let crowdTimeCheck = 1;
  function scheduledCrowd() {
    const { day, hour } = crowdTime?.() ?? { day: 1, hour: 12 };
    const weekend = (Math.max(1, Math.floor(day)) - 1) % 7 >= 5;
    if (weekend && hour >= 10 && hour < 21) return 2;
    if (!weekend && ((hour >= 7 && hour < 9.5) || (hour >= 17 && hour < 19.5))) return 2;
    return hour >= 6 && hour < 22 ? 1 : 0;
  }
  let crowdClock = 1 / 15;
  let seatedClock = 0.25;
  const posedSeats = new Set<CharacterActor>();
  let crowdPending = true;
  function updateCrowdLevel() {
    if (!rig || isHsr) { crowdPending = false; return; }
    let created = 0;
    let remaining = 0;
    for (const offset of [-RAIL_CAR_LENGTH, 0, RAIL_CAR_LENGTH]) {
      const count = Math.min(crowdSpots.length, [2, 7, offset === 0 ? 30 : 14][crowdLevel]!);
      for (let rank = 0; rank < count; rank++) {
        const z = offset + crowdSpots[rank]!.z;
        if (standing.some((s) => s.z === z)) continue;
        if (created >= 2) { remaining++; continue; }
        const x = crowdSpots[rank]!.x;
        const actor = passengerRig(rank * 3 + (offset === 0 ? 1 : offset < 0 ? 0 : 2))!.createActor({
          faceSeed: `地铁通勤乘客 ${offset} ${rank}`, streetPedestrian: true,
          gender: rank % 3 === 0 ? "female" : "male", height: 0.94 + (rank % 4) * 0.035,
          shirt: [0x475569, 0x166534, 0x64748b, 0x7c2d12, 0x334155, 0x6b5571, 0x64748b][rank],
          faceStyle: rank % 4 === 0 ? "glasses" : "none",
        });
        actor.group.position.set(x, 0.87, z);
        actor.setFacing(rank % 2 ? 0 : Math.PI);
        actor.setState("idle");
        cabin.add(actor.group);
        if ((rank + Math.round(offset)) % 4 === 0) actor.playGesture?.("text", true);
        standing.push({ actor, x, z, rank, enabled: true });
        created++;
      }
    }
    standing.forEach((s) => {
      const central = Math.abs(s.z) < 7.8;
      s.enabled = s.rank < [2, 7, central ? 30 : 14][crowdLevel]!;
      s.actor.group.visible = s.enabled;
    });
    crowdPending = remaining > 0;
  }
  const pathPoint = new THREE.Vector3();
  const walkPath = (actor: CharacterActor, points: THREE.Vector3[], progress: number, dt: number) => {
    let total = 0;
    for (let i = 1; i < points.length; i++) total += points[i]!.distanceTo(points[i - 1]!);
    let remaining = THREE.MathUtils.clamp(progress, 0, 1) * total;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!, b = points[i]!;
      const segment = a.distanceTo(b);
      if (remaining <= segment || i === points.length - 1) {
        pathPoint.copy(a).lerp(b, segment > 0 ? Math.min(1, remaining / segment) : 1);
        actor.group.position.copy(pathPoint);
        actor.setFacing(Math.atan2(b.x - a.x, b.z - a.z));
        actor.setState("walk");
        actor.update(dt);
        return;
      }
      remaining -= segment;
    }
  };
  let playerSaved: { parent: THREE.Object3D | null; position: THREE.Vector3; rotation: THREE.Quaternion; scale: THREE.Vector3 } | null = null;
  let playerActor: CharacterActor | undefined;
  let activity: RailCabinAction = "stand";
  let contact: RailContact | undefined;
  let motion: { points: THREE.Vector3[]; distance: number; finish: RailCabinAction; contact?: RailContact } | undefined;
  const handTarget = new THREE.Vector3();
  const localHand = new THREE.Vector3();
  const rearward = new THREE.Vector3();
  function requestAction(action: RailCabinAction): string | null {
    if (!playerActor || !playerSaved) return null;
    if (action === "crowd") {
      if (isHsr) return "高铁采用指定座位";
      crowdOverride = crowdOverride === null ? 0 : crowdOverride === 2 ? null : crowdOverride + 1;
      crowdLevel = crowdOverride ?? scheduledCrowd();
      crowdPending = true;
      return crowdOverride === null ? "自动客流" : ["平峰客流", "繁忙客流", "高峰拥挤"][crowdLevel]!;
    }
    const p = playerActor.group.position;
    if (action === "stand") {
      activity = "stand"; contact = undefined; motion = undefined;
      p.x = THREE.MathUtils.clamp(p.x, isHsr ? -0.32 : -0.72, isHsr ? 0.32 : 0.72);
      return RAIL_ACTION_LABELS[action];
    }
    let destination: THREE.Vector3;
    let selected: RailContact | undefined;
    if (action === "floor") {
      destination = new THREE.Vector3(0, 0.87, p.z);
    } else if (action === "next" || action === "previous") {
      const index = railCarIndex(p.z) + (action === "next" ? 1 : -1);
      if (index < -1 || index > 1) return "已到车列尽头";
      destination = new THREE.Vector3(0, 0.87, index * RAIL_CAR_LENGTH);
    } else {
      const available = action === "seat"
        ? contacts.filter((candidate) => !seatedSpecs.some((seat) =>
          Math.hypot(candidate.position.x - seat.x, candidate.position.z - seat.z) < 0.55))
        : contacts;
      selected = nearestRailContact(available, action, p);
      if (!selected) return "本节车厢没有可用接触点";
      destination = selected.position.clone();
    }
    const start = p.clone();
    // Stand in the aisle before walking to a different contact.
    motion = { points: railApproach(start, destination), distance: 0, finish: action, contact: selected };
    activity = "stand"; contact = undefined;
    return RAIL_ACTION_LABELS[action];
  }
  const leaveCabin = () => {
    if (!playerSaved || !playerActor) return;
    const group = playerActor.group;
    group.removeFromParent();
    playerSaved.parent?.add(group);
    group.position.copy(playerSaved.position);
    group.quaternion.copy(playerSaved.rotation);
    group.scale.copy(playerSaved.scale);
    group.visible = false;
    playerSaved = null;
    playerActor = undefined;
    activity = "stand"; contact = undefined; motion = undefined;
  };
  const seatRider = (actor: CharacterActor, spec: typeof seatedSpecs[number], dt: number) => {
    actor.group.position.set(spec.x, 0.87, spec.z);
    actor.setFacing(spec.yaw);
    actor.setState("sit");
    actor.update(dt, () => {
      _riderSeatTarget.set(spec.x, spec.seatY + 0.13 * actor.group.scale.y, spec.z);
      alignRideSeat(actor.group, _riderSeatTarget);
    }, { seatY: spec.seatY, floorY: 0.87, relativeToParent: true });
  };
  const routeForSeat = (spec: typeof seatedSpecs[number]) => [
    new THREE.Vector3(spec.x, 0.87, spec.z),
    new THREE.Vector3(0, 0.87, spec.z + (isHsr ? 0.35 : 0)),
    new THREE.Vector3(0, 0.87, 6.65),
    new THREE.Vector3(2.65, 0.87, 6.65),
  ];
  const exchangeIndices = isHsr ? [1, 2] : [0, 1];
  const exchangePaths = exchangeIndices.map((i) => routeForSeat(seatedSpecs[i]!));
  return {
    requestAction,
    stationRoot: local,
    stage(position: THREE.Vector3, yaw: number, station: number, covered: boolean, descent: number, view: THREE.Vector3, target: THREE.Vector3) {
      leaveCabin();
      local.visible = true;
      platform.visible = true;
      route.visible = false;
      underground.visible = covered;
      canopy.visible = !covered;
      cabin.visible = false;
      local.position.copy(position);
      local.rotation.y = yaw;
      sign.material = signs[station] ?? wallMat;
      const ramp = THREE.MathUtils.clamp(descent, 0, 1);
      offset.set(5.55 - ramp * 2.65, 6.05 - ramp * 3.05, -19.4 + ramp * 13.5);
      view.copy(offset.applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw).add(position));
      offset.set(0.4 + (1 - ramp) * 3.85, 1.93, 1.0);
      target.copy(offset.applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw).add(position));
    },
    inside(view: THREE.Vector3, target: THREE.Vector3, dt: number,
      player?: CharacterActor | null, input?: { x: number; y: number; cameraYaw: number }, stopTime?: number) {
      local.visible = false;
      cabin.visible = true;
      inspectorClock += dt;
      const stopped = stopTime !== undefined;
      const doorOpen = stopped ? Math.min(THREE.MathUtils.smoothstep(stopTime, 0.3, 1.1),
        1 - THREE.MathUtils.smoothstep(stopTime, 13, 13.8)) : 0;
      stopPlatform.visible = stopped && stopTime < 14;
      crowdTimeCheck += dt;
      if (crowdTimeCheck >= 1) {
        crowdTimeCheck = 0;
        const next = crowdOverride ?? scheduledCrowd();
        if (next !== crowdLevel) { crowdLevel = next; crowdPending = true; }
      }
      if (crowdPending) updateCrowdLevel();
      crowdClock += dt;
      seatedClock += dt;
      let seatedStep = 0;
      if (seatedClock >= 0.25) {
        seatedStep = seatedClock;
        seatedClock = 0;
      }
      let crowdStep = 0;
      if (crowdClock >= 1 / 12) {
        crowdStep = crowdClock;
        crowdClock = 0;
        const playerZ = playerActor?.group.position.z ?? 0;
        for (const s of standing) {
          s.actor.group.visible = s.enabled && Math.abs(s.z - playerZ) < 16;
          if (s.actor.group.visible) s.actor.update(crowdStep);
        }
      }
      for (const { side, leaf } of doorLeaves) leaf.position.z = 6.65 + side * (0.345 + doorOpen * 0.72);
      if (inspector) {
        inspector.group.visible = true;
        const walk = Math.min(1, inspectorClock / 18);
        inspector.group.position.set(isHsr ? 0 : -0.28, 0.87, -2.8 + walk * 8.6);
        inspector.setFacing(0);
        inspector.setState(walk < 1 ? "walk" : "idle");
        inspector.update(dt);
      }
      if (seatedRiders.length) {
        for (let i = 0; i < seatedRiders.length; i++) {
          const { actor, spec } = seatedRiders[i]!;
          const exchange = exchangeIndices.indexOf(i);
          const near = Math.abs(spec.z - (playerActor?.group.position.z ?? 0)) < 15;
          if (exchange < 0) actor.group.visible = near;
          if (!near && exchange < 0) { posedSeats.delete(actor); continue; }
          if (!stopped && !seatedStep && posedSeats.has(actor)) continue;
          if (exchange < 0 && !seatedStep && posedSeats.has(actor)) continue;
          if (exchange >= 0 && stopped) {
            const t = stopTime!;
            if (t < 1.15) { actor.group.visible = true; seatRider(actor, spec, dt); }
            else if (t < 7) {
              actor.group.visible = true;
              walkPath(actor, exchangePaths[exchange]!, (t - 1.15 - exchange * 0.45) / 5.4, dt);
            } else actor.group.visible = false;
          } else {
            actor.group.visible = exchange < 0 || !stopped;
            seatRider(actor, spec, seatedStep || 1 / 12);
            posedSeats.add(actor);
          }
        }
      }
      boarders.forEach((actor, i) => {
        if (!stopped || stopTime! < 7.2 + i * 0.5) {
          actor.group.visible = false;
          return;
        }
        const index = exchangeIndices[i]!;
        const spec = seatedSpecs[index]!;
        const t = stopTime! - 7.2 - i * 0.5;
        actor.group.visible = true;
        if (t >= 5.2) seatRider(actor, spec, dt);
        else walkPath(actor, [...exchangePaths[i]!].reverse(), t / 5.2, dt);
      });
      if (player && !playerSaved) {
        playerActor = player;
        const g = player.group;
        playerSaved = { parent: g.parent, position: g.position.clone(), rotation: g.quaternion.clone(), scale: g.scale.clone() };
        cabin.add(g);
        g.position.set(0, 0.87, -5.8);
        player.setFacing(0);
        g.visible = true;
      }
      if (playerActor && playerSaved) {
        // Clear the doorway before it closes and the train departs.
        if (activity === "stand" && Math.abs(playerActor.group.position.z - 6.65) < 0.6 &&
          doorOpen < 0.95 && playerActor.group.position.x > (isHsr ? 0.32 : 0.72)) {
          playerActor.group.position.x = Math.max(isHsr ? 0.32 : 0.72, playerActor.group.position.x - dt * 1.65);
        }
        const p = playerActor.group.position;
        let crowdPressure = 0;
        if (activity === "stand") {
          for (const s of standing) {
            if (!s.actor.group.visible) continue;
            const distance = Math.hypot(p.x - s.x, p.z - s.z);
            crowdPressure = Math.max(crowdPressure, 1 - THREE.MathUtils.smoothstep(distance, 0.49, 0.85));
          }
        }
        const movingInput = Boolean(input && Math.hypot(input.x, input.y) >= 0.12);
        if (movingInput) {
          if (activity !== "stand" || motion) {
            activity = "stand"; contact = undefined; motion = undefined;
            p.x = THREE.MathUtils.clamp(p.x, isHsr ? -0.32 : -0.72, isHsr ? 0.32 : 0.72);
          }
        }
        let heading: number | undefined;
        if (motion) {
          motion.distance += 1.65 * dt;
          const step = sampleRailPath(motion.points, motion.distance);
          p.copy(step.position);
          heading = step.yaw;
          if (step.done) {
            activity = motion.finish === "next" || motion.finish === "previous" ? "stand" : motion.finish;
            contact = motion.contact;
            motion = undefined;
            if (contact) playerActor.setFacing(contact.yaw);
            heading = undefined;
          }
        } else if (activity === "stand" && input) {
          const oldX = p.x, oldZ = p.z;
          heading = stepRailCabin(p, input, input.cameraYaw - train.rotation.y, dt, isHsr, doorOpen > 0.95, true);
          // Allow movement away from an existing contact, and slide along nearby passengers.
          for (const s of standing) {
            if (!s.actor.group.visible) continue;
            const before = Math.hypot(oldX - s.x, oldZ - s.z);
            const proposed = Math.hypot(p.x - s.x, p.z - s.z);
            if (crowdLevel === 2 && proposed < 0.55 && before > proposed) {
              const side = s.x >= p.x ? 1 : -1;
              s.x = THREE.MathUtils.clamp(s.x + side * dt * 0.55, -0.54, 0.54);
              s.actor.group.position.x = s.x;
            }
            if (Math.hypot(p.x - s.x, p.z - s.z) < Math.min(0.49, before)) {
              if (Math.hypot(p.x - s.x, oldZ - s.z) >= Math.min(0.49, before)) p.z = oldZ;
              else if (Math.hypot(oldX - s.x, p.z - s.z) >= Math.min(0.49, before)) p.x = oldX;
              else { p.x = oldX; p.z = oldZ; heading = undefined; }
            }
          }
        }
        if (heading !== undefined) playerActor.setFacing(heading);
        else if (contact) playerActor.setFacing(contact.yaw);
        if (activity === "seat" && contact) p.copy(contact.position);
        const seated = activity === "seat" || activity === "floor";
        playerActor.setState(seated ? "sit" : heading === undefined ? "idle" : "walk");
        if (activity === "seat" && contact?.seatY !== undefined) {
          const seat = contact;
          playerActor.update(dt, () => {
            handTarget.set(seat.position.x, seat.seatY! + 0.13 * playerActor!.group.scale.y, seat.position.z);
            alignRideSeat(playerActor!.group, handTarget);
          }, { seatY: seat.seatY!, floorY: 0.87, relativeToParent: true });
        } else {
          playerActor.update(dt, activity === "floor" ? () => {
            handTarget.set(p.x, 0.87 + 0.13 * playerActor!.group.scale.y, p.z);
            alignRideSeat(playerActor!.group, handTarget);
          } : undefined);
          if (contact && (activity === "horizontal" || activity === "vertical") && contact.hand) {
            playerActor.group.updateWorldMatrix(true, true);
            handTarget.copy(contact.hand);
            cabin.localToWorld(handTarget);
            localHand.copy(handTarget);
            playerActor.group.worldToLocal(localHand);
            rearward.set(0, 0, -1).transformDirection(playerActor.group.matrixWorld);
            bindRideHand(
              playerActor.group,
              localHand.x >= 0 ? "Left" : "Right",
              handTarget,
              rearward,
              false,
              activity === "vertical",
              undefined,
              activity === "horizontal" ? "bar_overhead" : "bar_vertical",
            );
          } else if (crowdPressure > 0 || activity === "wall" || activity === "joint") {
            const spine = mixamoBone(playerActor.group, "Spine");
            if (spine) spine.rotation.x -= crowdPressure > 0 ? crowdPressure * 0.055 : 0.12;
          }
        }
        const yaw = (input?.cameraYaw ?? 0) - train.rotation.y;
        view.copy(p).add(new THREE.Vector3(Math.sin(yaw) * 3.1, 1.35, Math.cos(yaw) * 3.1));
        // Keep the camera in the aisle, clear of seat backs and side walls.
        const cameraAisle = isHsr ? 0.20 : 0.54;
        view.x = THREE.MathUtils.clamp(view.x, -cameraAisle, cameraAisle);
        view.x = THREE.MathUtils.clamp(view.x + Math.sin(inspectorClock * 7) * crowdPressure * 0.018, -cameraAisle, cameraAisle);
        view.z = THREE.MathUtils.clamp(view.z, -23.05, 23.05);
        // Avoid the end vestibule when standing just inside the carriage.
        if (Math.abs(p.z) < 7.25 && Math.abs(view.z)>7.35) view.z = p.z - Math.sign(p.z)*2.1;
        if (Math.hypot(view.x - p.x, view.z - p.z) < 0.8) {
          view.z = p.z > 0 ? p.z - 1.2 : p.z + 1.2;
        }
        // A passing attendant can cross the camera's narrow aisle path.
        // Hide the rig while the lens is inside it and restore it on exit.
        if (inspector) {
          const q = inspector.group.position;
          inspector.group.visible = Math.hypot(view.x - q.x, view.z - q.z) > 1.05 &&
            Math.hypot(p.x - q.x, p.z - q.z) > 0.60;
        }
        target.copy(p).y += 1.28;
        playerActor.group.visible = activity !== "window";
        if (activity === "window" && contact) {
          const side = Math.sign(contact.position.x) || 1;
          view.set(side * 0.45, 2.25, p.z);
          target.set(side * 8, 2.20, p.z + Math.sin(yaw) * 3);
        }
        train.localToWorld(view);
        train.localToWorld(target);
        return;
      }
      train.updateMatrixWorld(true);
      view.copy(train.localToWorld(offset.set(isHsr ? 0.18 : 0.48, 2.22, -6.35)));
      target.copy(train.localToWorld(offset.set(isHsr ? -0.08 : -0.22, 1.95, 5.6)));
    },
    outside(position: THREE.Vector3, yaw: number) {
      leaveCabin();
      local.visible = true;
      platform.visible = false;
      cabin.visible = false;
      route.visible = true;
      local.position.copy(position);
      local.rotation.y = yaw;
    },
    dispose() {
      disposed = true;
      for (const driver of cabDrivers) { driver.group.removeFromParent(); driver.dispose(); }
      for (const s of standing) { s.actor.group.removeFromParent(); s.actor.dispose(); }
      railInstances.forEach((instance) => instance.dispose());
      leaveCabin();
      if (inspector) { inspector.group.removeFromParent(); inspector.dispose(); }
      for (const { actor } of seatedRiders) { actor.group.removeFromParent(); actor.dispose(); }
      for (const actor of boarders) { actor.group.removeFromParent(); actor.dispose(); }
      local.removeFromParent();
      cabin.removeFromParent();
      for (const item of disposables) item.dispose();
    },
  };
}
