import * as THREE from "three";
import type { CharacterRig } from "../gameplay/character";
import { alignRideSeat } from "../gameplay/rideContacts";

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

function makeRouteStripTexture(fromName: string, toName: string, isHsr: boolean) {
  return makeCanvasTexture(1024, 144, (ctx, w, h) => {
    ctx.fillStyle = isHsr ? "#0b192c" : "#071b24";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = isHsr ? "#b91c1c" : "#0ea5a4";
    ctx.fillRect(0, 0, w, 14);
    ctx.fillStyle = isHsr ? "#f59e0b" : "#38bdf8";
    ctx.fillRect(0, h - 8, w, 8);
    // Line badge
    ctx.fillStyle = isHsr ? "#dc2626" : "#10b981";
    ctx.beginPath();
    ctx.roundRect(28, 30, 168, 56, 12);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 30px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(isHsr ? "CR400AF" : "湾区快线", 112, 58);

    // Route progress dots
    const stops = [
      fromName.replace(/站$/, ""),
      isHsr ? "直达运行中" : "前方换乘",
      isHsr ? "350 km/h" : "准点运行",
      toName.replace(/站$/, ""),
    ];
    ctx.strokeStyle = isHsr ? "#f59e0b" : "#22d3ee";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(260, 56);
    ctx.lineTo(940, 56);
    ctx.stroke();
    stops.forEach((label, idx) => {
      const sx = 260 + idx * 226;
      ctx.fillStyle = idx === 3 ? "#facc15" : idx === 0 ? "#94a3b8" : "#22d3ee";
      ctx.beginPath();
      ctx.arc(sx, 56, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f8fafc";
      ctx.font = idx === 3 ? "800 26px system-ui, sans-serif" : "600 23px system-ui, sans-serif";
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
) {
  const local = new THREE.Group();
  const platform = new THREE.Group();
  platform.name = isHsr ? "高铁站台" : "地铁站台";
  const cabin = new THREE.Group();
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
  const routeStripTex = trackTex(makeRouteStripTexture(names[0] ?? "出发", names[1] ?? "到达", isHsr));

  const box = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const cyl = trackGeo(new THREE.CylinderGeometry(1, 1, 1, 14));
  const tileMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xdbe4ea, map: floorTex, roughness: 0.34, metalness: 0.08 }));
  const wallMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe6eef2, roughness: 0.42, metalness: 0.14 }));
  const darkAlloyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.55 }));
  const stainlessMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.22, metalness: 0.85 }));
  const railSteelMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.26, metalness: 0.88 }));
  const ballastMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3f4750, roughness: 0.92 }));
  const sleeperMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.85 }));
  const seatMat = trackMat(new THREE.MeshStandardMaterial({
    color: isHsr ? 0x1d4ed8 : 0x0f766e,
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
    color: isHsr ? 0xf59e0b : 0x22d3ee,
    emissive: isHsr ? 0xf59e0b : 0x0ea5e9,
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
    block(cabin, isHsr ? woodTrimMat : wallMat, 0, 1.98, ez, 2.84, 2.36, 0.12);
    block(cabin, glassMat, 0, 1.92, ez - Math.sign(ez) * 0.07, 1.05, 1.92, 0.04);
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

  // Exterior rushing speed-streak light strips visible outside panoramic windows
  const speedStreaks: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    for (let s = 0; s < 5; s++) {
      const streak = block(cabin, ledAccentMat, side * 2.15, 1.85 + (s % 2) * 0.35, -6 + s * 3.0, 0.04, 0.05, 1.4);
      speedStreaks.push(streak);
    }
  }

  for (const side of [-1, 1]) {
    const x = side * 1.40;
    // Lower side wall wainscot + upper window header
    block(cabin, isHsr ? woodTrimMat : wallMat, x, 1.24, 0, 0.12, 0.88, 15.6);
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
        block(cabin, glassMat, x - side * 0.04, 2.16, wz + 1.0, 0.03, 0.98, 1.62);
      }
      // 2+2 Forward-facing sculpted reclining seats with white headrest covers & armrests
      for (let sz = -5.4; sz <= 5.4; sz += 1.35) {
        for (const pairOff of [0.64, 1.12]) {
          const sx = side * pairOff;
          block(cabin, seatMat, sx, 1.18, sz, 0.44, 0.12, 0.48); // seat cushion
          const back = block(cabin, seatMat, sx, 1.62, sz - 0.22, 0.43, 0.76, 0.11);
          back.rotation.x = -0.14;
          block(cabin, headrestMat, sx, 1.92, sz - 0.25, 0.36, 0.22, 0.12); // crisp white headrest
          block(cabin, darkAlloyMat, sx, 0.98, sz, 0.30, 0.28, 0.34); // pedestal
        }
        // Shared center armrest
        block(cabin, darkAlloyMat, side * 0.88, 1.34, sz - 0.04, 0.06, 0.06, 0.40);
      }
    } else {
      // === Modern Shenzhen Metro Interior: Longitudinal Ergonomic Benches + Grab Poles + Dynamic LED Route Maps ===
      pole(cabin, stainlessMat, side * 0.74, 2.82, 0, 0.018, 14.8, Math.PI / 2, 0);
      for (const z of [-6.15, -2.05, 2.05, 6.15]) {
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

        // Cylindrical vertical stainless grab poles + overhead hand-straps
        pole(cabin, stainlessMat, side * 0.74, 1.98, z + 1.18, 0.022, 2.28);
        for (const shift of [-0.62, 0.0, 0.62]) {
          pole(cabin, darkAlloyMat, side * 0.74, 2.70, z + shift, 0.008, 0.22);
          block(cabin, seatMat, side * 0.74, 2.57, z + shift, 0.026, 0.09, 0.11);
        }
      }
    }
  }

  const offset = new THREE.Vector3();
  const _riderSeatTarget = new THREE.Vector3();
  const inspector = rig?.createActor({ faceSeed: isHsr ? "高铁乘务员" : "地铁巡检员", shirt: isHsr ? 0x1e3a8a : 0x254955 });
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
  const seatedRiders = rig
    ? seatedSpecs.map((spec, idx) => {
        const actor = rig.createActor({ faceSeed: `${isHsr ? "高铁" : "地铁"}乘客${idx + 1}`, shirt: spec.shirt });
        actor.group.name = `${isHsr ? "高铁" : "地铁"}就座乘客 ${idx + 1}`;
        actor.group.position.set(spec.x, 0.87, spec.z);
        actor.setFacing(spec.yaw);
        actor.setState("sit");
        cabin.add(actor.group);
        return { actor, spec };
      })
    : [];
  return {
    stage(position: THREE.Vector3, yaw: number, station: number, covered: boolean, descent: number, view: THREE.Vector3, target: THREE.Vector3) {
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
    inside(view: THREE.Vector3, target: THREE.Vector3, dt: number) {
      local.visible = false;
      cabin.visible = true;
      inspectorClock += dt;
      // Rush exterior speed streaks past the panoramic windows
      for (let i = 0; i < speedStreaks.length; i++) {
        const s = speedStreaks[i]!;
        s.position.z = ((s.position.z - dt * (isHsr ? 42 : 24) + 7.5) % 15 + 15) % 15 - 7.5;
      }
      if (inspector) {
        const cycle = inspectorClock % 10;
        inspector.group.position.set(isHsr ? 0.0 : -0.28, 0.87, cycle < 5 ? -1.1 + cycle * 1.05 : 4.15 - (cycle - 5) * 1.05);
        inspector.setFacing(cycle < 5 ? 0 : Math.PI);
        inspector.update(dt);
      }
      if (seatedRiders.length) {
        cabin.updateMatrixWorld(true);
        for (let i = 0; i < seatedRiders.length; i++) {
          const { actor, spec } = seatedRiders[i]!;
          actor.group.position.set(spec.x, 0.87, spec.z);
          actor.setFacing(spec.yaw);
          actor.setState("sit");
          actor.update(dt, () => {
            _riderSeatTarget.set(spec.x, spec.seatY + 0.13 * actor.group.scale.y, spec.z);
            cabin.localToWorld(_riderSeatTarget);
            alignRideSeat(actor.group, _riderSeatTarget);
          });
        }
      }
      train.updateMatrixWorld(true);
      view.copy(train.localToWorld(offset.set(isHsr ? 0.18 : 0.48, 2.22, -6.35)));
      target.copy(train.localToWorld(offset.set(isHsr ? -0.08 : -0.22, 1.95, 5.6)));
    },
    outside(position: THREE.Vector3, yaw: number) {
      local.visible = true;
      platform.visible = false;
      cabin.visible = false;
      route.visible = true;
      local.position.copy(position);
      local.rotation.y = yaw;
    },
    dispose() {
      if (inspector) { inspector.group.removeFromParent(); inspector.dispose(); }
      for (const { actor } of seatedRiders) { actor.group.removeFromParent(); actor.dispose(); }
      local.removeFromParent();
      cabin.removeFromParent();
      for (const item of disposables) item.dispose();
    },
  };
}
