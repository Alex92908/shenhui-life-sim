import * as THREE from "three";
import { createGLTFLoader } from "./modelLoader";

export type CommercialLayout =
  | "cafe"
  | "market"
  | "mall"
  | "daqianli"
  | "classroom"
  | "clinic"
  | "library"
  | "officeLobby"
  | "restaurant"
  | "hotel"
  | "cinema"
  | "gym"
  | "ktv"
  | "dojo"
  | "policeStation"
  | "courthouse"
  | "teahouse"
  | "apartment"
  | "barLounge"
  | "techOffice"
  | "villaResort"
  | "villaGlass"
  | "styleNordic"
  | "styleLuxury"
  | "styleIndustrial"
  | "styleJapanese"
  | "styleChinese"
  | "convenienceStore"
  | "borderPort"
  | "nightMarketDiner"
  | "barberFashion"
  | "carShowroom"
  | "esportsLounge"
  | "worldTheater"
  | "concertArena"
  | "villageRental"
  | "recycleStation"
  | "secondhandWarehouse"
  | "daipaidongKitchen"
  | "milkTeaShop"
  | "barberShop"
  | "erClinic"
  | "airportGates"
  | "airportApron"
  | "bankHall"
  | "undergroundParking"
  | "szNorthHsr"
  | "baoanAirportT3"
  | "busTerminal"
  | "metroHubHall"
  | "hkChaChaanTeng"
  | "gzDimSumHall"
  | "macauCasinoHall"
  | "universityCampus"
  | "fireStation";

/** Published Elements directory: GF–L3 and the five zones. This is not a traced floor plan. */
export const ELEMENTS_FLOORS = ["GF", "L1", "L2", "L3"] as const;
export const ELEMENTS_ZONES = ["金區", "木區", "水區", "火區", "土區"] as const;
const ELEMENTS_RISE = 3.15;

export function elementsCirculation() {
  const floors = ELEMENTS_FLOORS.map((name, index) => ({ name, y: index * ELEMENTS_RISE }));
  const escalators = floors.slice(0, -1).map((floor, index) => ({
    name: `${floor.name}至${floors[index + 1]!.name}扶梯`,
    fromY: floor.y,
    toY: floors[index + 1]!.y,
    side: index % 2 === 0 ? -1 : 1,
  }));
  return { floors, escalators, zones: ELEMENTS_ZONES };
}
export type InteriorFixture = { x: number; z: number; w: number; d: number; h: number };

export const CAFE_TABLES = [
  { x: -3.6, z: 1.7 },
  { x: 3.6, z: 1.7 },
  { x: -3.6, z: -0.8 },
] as const;

function makeCivicCanvasTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

type HighResCivicLayout =
  | "clinic"
  | "szNorthHsr"
  | "baoanAirportT3"
  | "metroHubHall"
  | "mall"
  | "market"
  | "cafe"
  | "restaurant"
  | "techOffice"
  | "officeLobby"
  | "villaResort"
  | "villaGlass";

function buildHighResCivicInterior(
  layout: HighResCivicLayout,
  width: number,
  depth: number,
): { mesh: THREE.Group; obstacles: InteriorFixture[] } {
  const group = new THREE.Group();
  const obstacles: InteriorFixture[] = [];
  const occupy = (x: number, z: number, w: number, d: number, h: number) => obstacles.push({ x, z, w, d, h });
  const rear = -depth / 2;
  const halfW = width * 0.5;

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 16);
  const corianMat = new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.22, metalness: 0.05, clearcoat: 0.65 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.24, metalness: 0.84 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.40, metalness: 0.55 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.36, roughness: 0.08, metalness: 0.15, clearcoat: 0.95, depthWrite: false });
  const cyanLed = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 1.4, roughness: 0.2 });
  const greenLed = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 1.4, roughness: 0.2 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.26, metalness: 0.78 });
  const redCrossMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.85, roughness: 0.25 });
  const tealMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.42, metalness: 0.18 });
  const blueSeatMat = new THREE.MeshStandardMaterial({ color: 0x1e40af, roughness: 0.52, metalness: 0.12 });
  const curtainMat = new THREE.MeshStandardMaterial({ color: 0x99f6e4, roughness: 0.78, side: THREE.DoubleSide });

  const addBox = (mat: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, rx = 0, ry = 0) => {
    const m = new THREE.Mesh(boxGeo, mat);
    m.position.set(x, y, z);
    m.scale.set(w, h, d);
    m.rotation.set(rx, ry, 0);
    m.receiveShadow = true;
    group.add(m);
    return m;
  };
  const addCyl = (mat: THREE.Material, x: number, y: number, z: number, rTop: number, rBot: number, h: number) => {
    const g = rTop === rBot ? cylGeo : new THREE.CylinderGeometry(rTop, rBot, h, 18);
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y, z);
    if (rTop === rBot) m.scale.set(rTop, h, rTop);
    m.receiveShadow = true;
    group.add(m);
    return m;
  };
  const addScreen = (tex: THREE.CanvasTexture | null, x: number, y: number, z: number, w: number, h: number, ry = 0) => {
    const mat = new THREE.MeshBasicMaterial({ map: tex ?? undefined, color: tex ? 0xffffff : 0x0f172a });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    group.add(m);
    return m;
  };

  if (layout === "clinic") {
    group.name = "深圳市人民医院 · 多科室智慧门诊与急诊大厅";
    // 1. Central Triage & Registration Nurse Station (分诊导诊大厅)
    addBox(tealMat, 0, 0.52, rear + 1.4, 4.8, 1.04, 0.84);
    addBox(corianMat, 0, 1.08, rear + 1.4, 4.96, 0.08, 0.94);
    addBox(glassMat, 0, 1.52, rear + 1.84, 4.6, 0.78, 0.04);
    addBox(cyanLed, 0, 0.14, rear + 1.84, 4.7, 0.05, 0.03);
    for (const mx of [-1.2, 1.2]) {
      addBox(darkMetal, mx, 1.36, rear + 1.35, 0.52, 0.34, 0.05);
      addBox(steelMat, mx, 1.16, rear + 1.35, 0.10, 0.16, 0.08);
    }
    occupy(0, rear + 1.4, 4.96, 0.94, 1.2);

    // Glowing 3D Red Cross Emblem + Multi-Department LED Calling Queue Board
    addBox(darkMetal, 0, 2.55, rear + 0.16, 5.4, 1.08, 0.10);
    const queueTex = makeCivicCanvasTex(1024, 224, (ctx, w, h) => {
      ctx.fillStyle = "#081c30";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#0f766e";
      ctx.fillRect(0, 0, w, 48);
      ctx.fillStyle = "#ffffff";
      ctx.font = "800 30px system-ui";
      ctx.fillText("✚  城市人民医院 · 智慧分诊叫号   PEOPLE'S HOSPITAL", 26, 34);
      ctx.fillStyle = "#38bdf8"; ctx.font = "700 24px system-ui";
      ctx.fillText("【内科诊室】108号 → 1号诊室", 28, 92);
      ctx.fillStyle = "#4ade80";
      ctx.fillText("【影像CT室】302号 → CT 扫描区", 520, 92);
      ctx.fillStyle = "#facc15";
      ctx.fillText("【急诊抢救】205号 → 抢救床 2", 28, 146);
      ctx.fillStyle = "#f472b6";
      ctx.fillText("【中心药房】089号 → 1号取药窗", 520, 146);
      ctx.fillStyle = "#94a3b8"; ctx.font = "600 20px system-ui";
      ctx.fillText("请持医保电子凭证按科室指引候诊 · 急危重症优先绿色通道", 28, 198);
    });
    addScreen(queueTex, 0.34, 2.55, rear + 0.22, 4.35, 0.92);
    addBox(redCrossMat, -2.22, 2.55, rear + 0.24, 0.48, 0.15, 0.06);
    addBox(redCrossMat, -2.22, 2.55, rear + 0.24, 0.15, 0.48, 0.06);

    // Helper for crisp Department Header Signs (不同科室发光牌)
    const addDeptSign = (title: string, sub: string, bg: string, x: number, y: number, z: number, ry = 0) => {
      const tex = makeCivicCanvasTex(512, 112, (ctx, w, h) => {
        ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "#ffffff"; ctx.fillRect(0, h - 8, w, 8);
        ctx.font = "800 38px system-ui"; ctx.textAlign = "center";
        ctx.fillText(title, w / 2, 48);
        ctx.fillStyle = "#e0f2fe"; ctx.font = "600 22px system-ui";
        ctx.fillText(sub, w / 2, 86);
      });
      addScreen(tex, x, y, z, 2.55, 0.54, ry);
    };

    // 2. Department A (West Rear): 内科诊室 (Internal Medicine) + X-Ray Lightbox
    addDeptSign("🩺 内科诊室", "INTERNAL MEDICINE", "#0369a1", -halfW + 3.2, 2.95, rear + 0.26);
    addBox(glassMat, -4.1, 1.48, rear + 2.25, 0.06, 2.55, 3.6);
    occupy(-4.1, rear + 2.25, 0.12, 3.65, 2.7);
    const xrayTex = makeCivicCanvasTex(384, 256, (ctx, w, h) => {
      ctx.fillStyle = "#091826"; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#7dd3fc"; ctx.lineWidth = 4;
      ctx.strokeRect(12, 12, w - 24, h - 24);
      // Stylized chest X-ray ribs silhouette
      ctx.strokeStyle = "rgba(186,230,253,0.75)"; ctx.lineWidth = 5;
      for (let r = 0; r < 5; r++) {
        ctx.beginPath(); ctx.ellipse(w / 2, 82 + r * 26, 78 - r * 6, 12, 0, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.fillStyle = "#38bdf8"; ctx.font = "700 22px monospace";
      ctx.fillText("DR CHEST · NORMAL", 26, 40);
    });
    addScreen(xrayTex, -halfW + 0.16, 1.75, rear + 2.2, 1.35, 0.92, Math.PI / 2);

    // 3. Department B (East Rear): 外科 / 急诊抢救室 (Emergency & Surgery + ECG Monitor + Surgical Light)
    addDeptSign("🚑 外科 · 急诊抢救", "EMERGENCY & SURGERY", "#b91c1c", halfW - 3.2, 2.95, rear + 0.26);
    addBox(curtainMat, 4.1, 1.48, rear + 2.25, 0.05, 2.55, 3.6);
    addCyl(steelMat, 4.1, 2.78, rear + 2.25, 0.02, 0.02, 3.6);
    occupy(4.1, rear + 2.25, 0.12, 3.65, 2.7);
    const ecgTex = makeCivicCanvasTex(256, 160, (ctx, w, h) => {
      ctx.fillStyle = "#05141c"; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#22c55e"; ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(10, 88); ctx.lineTo(70, 88); ctx.lineTo(86, 32); ctx.lineTo(102, 128);
      ctx.lineTo(118, 88); ctx.lineTo(175, 88); ctx.lineTo(192, 40); ctx.lineTo(206, 118); ctx.lineTo(246, 88);
      ctx.stroke();
      ctx.fillStyle = "#4ade80"; ctx.font = "700 24px monospace";
      ctx.fillText("HR 72   SpO2 99%", 16, 28);
    });
    const bx = 5.6;
    addBox(steelMat, bx, 0.36, rear + 2.6, 0.84, 0.52, 1.92);
    addBox(corianMat, bx, 0.68, rear + 2.6, 0.94, 0.18, 2.04);
    addBox(corianMat, bx, 0.82, rear + 1.82, 0.64, 0.12, 0.34);
    addBox(steelMat, bx - 0.48, 0.82, rear + 2.5, 0.04, 0.24, 1.35);
    addCyl(steelMat, bx + 0.58, 1.05, rear + 1.75, 0.018, 0.025, 2.05);
    addBox(darkMetal, bx + 0.64, 1.24, rear + 2.25, 0.38, 0.28, 0.16);
    addScreen(ecgTex, bx + 0.64, 1.24, rear + 2.34, 0.34, 0.22);
    // Overhead surgical lamp ring
    const surgLamp = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 10, 24), cyanLed);
    surgLamp.rotation.x = Math.PI / 2;
    surgLamp.position.set(bx, 2.75, rear + 2.4);
    group.add(surgLamp);
    occupy(bx, rear + 2.6, 0.96, 2.06, 0.88);

    // 4. Department C (West Mid-Front): 影像检验科 · CT 扫描仪 (Radiology CT Gantry Ring + Patient Table)
    const ctX = -halfW + 2.4, ctZ = 2.4;
    addDeptSign("🩻 影像检验科 · CT室", "RADIOLOGY & CT SCAN", "#1d4ed8", ctX, 2.95, ctZ - 1.2);
    const ctRing = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.26, 14, 28), corianMat);
    ctRing.position.set(ctX, 1.18, ctZ - 0.55);
    group.add(ctRing);
    const ctGlow = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.04, 8, 24), cyanLed);
    ctGlow.position.set(ctX, 1.18, ctZ - 0.32);
    group.add(ctGlow);
    addBox(corianMat, ctX, 0.42, ctZ + 0.55, 0.72, 0.76, 1.75); // CT patient table
    addBox(blueSeatMat, ctX, 0.84, ctZ + 0.55, 0.64, 0.08, 1.65);
    occupy(ctX, ctZ, 2.1, 2.4, 2.0);

    // 5. Department D (East Mid-Front): 中心西药房 (Central Pharmacy Dispensing Counter)
    const phX = halfW - 2.3, phZ = 2.4;
    addDeptSign("💊 中心西药房 · 取药窗", "CENTRAL PHARMACY", "#047857", phX, 2.95, phZ - 1.1);
    addBox(tealMat, phX, 0.52, phZ, 3.2, 1.04, 0.78);
    addBox(corianMat, phX, 1.08, phZ, 3.32, 0.08, 0.88);
    addBox(glassMat, phX, 1.65, phZ + 0.36, 3.1, 1.05, 0.04);
    occupy(phX, phZ, 3.35, 0.92, 1.8);

    // Central Ergonomic Waiting Bench Rows
    for (const bz of [0.4, 2.6]) {
      addBox(steelMat, 0, 0.24, bz, 2.6, 0.08, 0.14);
      for (const ox of [-0.85, 0, 0.85]) {
        addBox(blueSeatMat, ox, 0.44, bz, 0.68, 0.10, 0.50);
        addBox(blueSeatMat, ox, 0.72, bz - 0.22, 0.68, 0.48, 0.08, -0.12);
      }
      occupy(0, bz, 2.7, 0.60, 0.92);
    }
    const medLight = new THREE.PointLight(0xe0f7ff, 2.5, 26, 1.2);
    medLight.position.set(0, 3.6, 0.2);
    group.add(medLight);
  } else if (layout === "cafe") {
    group.name = "咖啡馆片场 · CURRENT COFFEE（home-designer 完整片场）";
    // Warm timber-slat feature wall + backlit artisan coffee menu board + warm pendant globes
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.48 });
    const walnutShelfMat = new THREE.MeshStandardMaterial({ color: 0x4a2e1b, roughness: 0.44 });
    const warmLed = new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xf59e0b, emissiveIntensity: 1.45, roughness: 0.2 });
    const umbrellaMat = new THREE.MeshStandardMaterial({ color: 0xf8f5ee, roughness: 0.62, side: THREE.DoubleSide });
    const patioDeckMat = new THREE.MeshStandardMaterial({ color: 0xa47148, roughness: 0.65 });
    const cafeGlassMat = new THREE.MeshPhysicalMaterial({ color: 0xdbeafe, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.26, clearcoat: 0.9 });
    for (let sx = -4.2; sx <= 4.2; sx += 0.35) {
      addBox(woodMat, sx, 1.75, rear + 0.10, 0.12, 3.2, 0.08);
    }
    const menuTex = makeCivicCanvasTex(768, 224, (ctx, w, h) => {
      ctx.fillStyle = "#18181b"; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#d97706"; ctx.lineWidth = 6; ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = "#fbbf24"; ctx.font = "800 34px system-ui"; ctx.fillText("☕ CURRENT COFFEE · 湾区烘焙片场", 32, 54);
      ctx.fillStyle = "#f8fafc"; ctx.font = "600 24px system-ui";
      ctx.fillText("手冲耶加雪菲  ¥32      澳白 Flat White  ¥28", 32, 114);
      ctx.fillText("生椰拿铁      ¥26      海盐焦糖可颂    ¥22", 32, 166);
    });
    addScreen(menuTex, 0.6, 2.42, rear + 0.18, 4.4, 1.12);
    for (const px of [-1.2, 0.6, 2.4]) {
      addCyl(darkMetal, px, 3.0, rear + 1.65, 0.015, 0.015, 0.9);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), warmLed);
      bulb.position.set(px, 2.52, rear + 1.65);
      group.add(bulb);
    }
    // Right-wing floor-to-ceiling walnut bookshelf wall with colorful art/design volumes
    const shelfX = width / 2 - 0.26;
    for (let sy = 0.45; sy <= 2.75; sy += 0.46) {
      addBox(walnutShelfMat, shelfX, sy, -0.4, 0.36, 0.04, 4.4);
    }
    for (let sz = -2.5; sz <= 1.7; sz += 1.05) {
      addBox(walnutShelfMat, shelfX, 1.6, sz, 0.36, 2.8, 0.05);
    }
    const bookPalette = [0xb45309, 0x1d4ed8, 0x047857, 0xbe123c, 0xd97706, 0x334155];
    for (let bi = 0; bi < 18; bi++) {
      const row = bi % 5;
      const bz = -2.2 + Math.floor(bi / 5) * 1.02 + (bi % 2) * 0.24;
      const bMat = new THREE.MeshStandardMaterial({ color: bookPalette[bi % bookPalette.length]!, roughness: 0.68 });
      addBox(bMat, shelfX - 0.02, 0.62 + row * 0.46, bz, 0.22, 0.28, 0.14);
    }
    // Left-front glazed terrace patio with 2 crisp ribbed café umbrellas + bistro tables (home-designer signature!)
    const patioX = -width / 2 + 1.85;
    addBox(patioDeckMat, patioX, 0.025, 2.35, 3.2, 0.05, 3.8);
    for (const mz of [0.55, 2.35, 4.15]) {
      addBox(darkMetal, patioX + 1.62, 1.75, mz, 0.06, 3.4, 0.06);
    }
    addBox(cafeGlassMat, patioX + 1.62, 1.75, 2.35, 0.03, 3.2, 3.5);
    for (const uz of [1.45, 3.25]) {
      addCyl(darkMetal, patioX, 1.28, uz, 0.025, 0.025, 2.5);
      addCyl(darkMetal, patioX, 0.06, uz, 0.24, 0.26, 0.08);
      const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.08, 0.34, 16, 1, true), umbrellaMat);
      canopy.position.set(patioX, 2.48, uz);
      group.add(canopy);
      addCyl(corianMat, patioX, 0.74, uz, 0.44, 0.44, 0.04);
    }
    occupy(0.6, rear + 1.65, 3.7, 0.98, 1.1);
    const cafeLight = new THREE.PointLight(0xffedd5, 2.5, 22, 1.2);
    cafeLight.position.set(0, 3.1, 0.4);
    group.add(cafeLight);
  } else if (layout === "restaurant") {
    group.name = "餐厅片场 · 湾区粤味（散座+包间+VIP+商用后厨+骑楼）";
    // Crimson/walnut Lingnan lattice backdrop + backlit restaurant crest + glowing warm pendant lanterns
    const walnutMat = new THREE.MeshStandardMaterial({ color: 0x5c2c16, roughness: 0.46 });
    const crimsonMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.5 });
    const warmGlow = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 1.4, roughness: 0.2 });
    const qilouCream = new THREE.MeshStandardMaterial({ color: 0xf3ead8, roughness: 0.62 });
    const restGlass = new THREE.MeshPhysicalMaterial({ color: 0xe2e8f0, roughness: 0.1, metalness: 0.12, transparent: true, opacity: 0.28, clearcoat: 0.85 });
    addBox(walnutMat, 0, 1.85, rear + 0.12, 8.4, 3.2, 0.10);
    const restTex = makeCivicCanvasTex(768, 160, (ctx, w, h) => {
      ctx.fillStyle = "#450a0a"; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#f59e0b"; ctx.lineWidth = 6; ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = "#fde68a"; ctx.font = "800 44px system-ui"; ctx.textAlign = "center";
      ctx.fillText("🏮 湾区粤味 · 烧腊点心酒楼片场", w / 2, 72);
      ctx.fillStyle = "#fef3c7"; ctx.font = "600 24px system-ui";
      ctx.fillText("大堂散座 · 梅兰/竹菊包间 · VIP厅 · 明档后厨 · 骑楼露天", w / 2, 122);
    });
    addScreen(restTex, 0, 2.75, rear + 0.20, 5.4, 1.02);
    // Rear-left glass-fronted Commercial Stainless-Steel Open Kitchen (商用明档后厨)
    const kitX = -width / 2 + 2.3;
    addBox(steelMat, kitX, 0.46, rear + 1.05, 3.4, 0.92, 0.78);
    addBox(steelMat, kitX, 2.28, rear + 0.85, 3.2, 0.58, 0.95); // stainless commercial exhaust hood
    addBox(restGlass, kitX, 1.48, rear + 1.46, 3.4, 1.12, 0.04);
    const kitTex = makeCivicCanvasTex(512, 96, (ctx, w, h) => {
      ctx.fillStyle = "#0f172a"; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#fb923c"; ctx.font = "800 32px system-ui"; ctx.textAlign = "center";
      ctx.fillText("🔥 商用明档后厨 · OPEN KITCHEN", w / 2, 60);
    });
    addScreen(kitTex, kitX, 2.78, rear + 1.42, 2.9, 0.48);
    // Right-wing 2 Walnut-Lattice Private Rooms (梅兰/竹菊包间) + Crimson-Gold VIP Banquet Room
    const privX = width / 2 - 2.05;
    for (const [pz, roomLabel, isVip] of [[-2.4, "梅兰包间", false], [0.2, "竹菊包间", false], [2.8, "👑 荔湾 VIP 厅", true]] as const) {
      addBox(isVip ? crimsonMat : walnutMat, privX, 1.45, pz - 1.25, 3.5, 2.9, 0.08);
      for (let gx = privX - 1.65; gx <= privX - 0.1; gx += 0.38) {
        addBox(walnutMat, gx, 1.45, pz, 0.05, 2.8, 0.05);
      }
      addCyl(isVip ? crimsonMat : walnutMat, privX + 0.35, 0.76, pz, isVip ? 0.95 : 0.78, isVip ? 0.95 : 0.78, 0.06);
      addCyl(corianMat, privX + 0.35, 0.81, pz, isVip ? 0.52 : 0.40, isVip ? 0.52 : 0.40, 0.03); // lazy Susan
      const pTex = makeCivicCanvasTex(384, 80, (ctx, w, h) => {
        ctx.fillStyle = isVip ? "#7f1d1d" : "#291a10"; ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = "#f59e0b"; ctx.lineWidth = 4; ctx.strokeRect(4, 4, w - 8, h - 8);
        ctx.fillStyle = "#fde68a"; ctx.font = "700 30px system-ui"; ctx.textAlign = "center";
        ctx.fillText(roomLabel, w / 2, 52);
      });
      addScreen(pTex, privX - 1.72, 2.48, pz, 1.35, 0.34, Math.PI / 2);
    }
    // Restroom signage bay (男女洗手间) near rear-right corner
    const wcTex = makeCivicCanvasTex(384, 96, (ctx, w, h) => {
      ctx.fillStyle = "#1e293b"; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#38bdf8"; ctx.font = "700 30px system-ui"; ctx.textAlign = "center";
      ctx.fillText("🚻 男 / 女 洗手间 · WC", w / 2, 60);
    });
    addScreen(wcTex, width / 2 - 1.6, 2.38, rear + 0.22, 1.85, 0.44);
    // Left-wing Lingnan Qilou Arcade Colonnade (骑楼露天外摆柱廊)
    const qX = -width / 2 + 1.25;
    for (const qz of [-1.2, 1.2, 3.6]) {
      addBox(qilouCream, qX, 1.75, qz, 0.34, 3.5, 0.34);
    }
    addBox(qilouCream, qX, 3.25, 1.2, 0.38, 0.42, 5.4);
    for (const lx of [-3.2, 0, 3.2]) {
      addCyl(darkMetal, lx, 3.3, 1.2, 0.015, 0.015, 0.8);
      const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 10), crimsonMat);
      lantern.scale.set(1, 0.82, 1);
      lantern.position.set(lx, 2.82, 1.2);
      group.add(lantern);
      addBox(warmGlow, lx, 2.60, 1.2, 0.14, 0.06, 0.14);
    }
    occupy(0, rear + 1.55, 4.4, 0.98, 1.1);
    const restLight = new THREE.PointLight(0xffedd5, 2.6, 24, 1.2);
    restLight.position.set(0, 3.3, 0.8);
    group.add(restLight);
  } else if (layout === "techOffice" || layout === "officeLobby") {
    group.name = layout === "techOffice" ? "办公室片场 · 回字形研发办公+独立办公室+茶水间" : "甲级写字楼 · 挑高商务大堂";
    // Sleek corporate glass-and-aluminum wall + live GBA Tech/KPI LED screen + linear architectural ceiling light bars
    addBox(darkMetal, 0, 2.25, rear + 0.14, 6.4, 2.4, 0.10);
    const corpTex = makeCivicCanvasTex(1024, 256, (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, "#0f172a"); grad.addColorStop(1, "#0c4a6e");
      ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#38bdf8"; ctx.fillRect(0, 0, w, 10);
      ctx.fillStyle = "#ffffff"; ctx.font = "800 44px system-ui"; ctx.textAlign = "center";
      ctx.fillText(layout === "techOffice" ? "BAY AREA AI LAB · 湾区科创研发中心" : "GBA TOWER · 湾区甲级商务中心", w / 2, 105);
      ctx.fillStyle = "#7dd3fc"; ctx.font = "600 26px monospace";
      ctx.fillText(layout === "techOffice" ? "回字形研发大厅 · 玻璃独立办公室 · 会议室 · 独立茶水间" : "WELCOME · 礼宾前台 · 1F–68F 高速电梯厅", w / 2, 178);
    });
    addScreen(corpTex, 0, 2.38, rear + 0.21, 5.8, 1.48);
    for (const lx of [-3.6, 0, 3.6]) {
      addBox(cyanLed, lx, 3.85, 0, 0.14, 0.05, depth - 3.0);
    }
    if (layout === "officeLobby") {
      // Marble concierge desk + twin brushed-steel elevator doors with glowing floor indicators
      addBox(darkMetal, 0, 0.52, rear + 2.2, 4.2, 1.04, 0.90);
      addBox(corianMat, 0, 1.08, rear + 2.2, 4.35, 0.08, 0.98);
      occupy(0, rear + 2.2, 4.4, 1.0, 1.15);
      for (const ex of [-5.2, 5.2]) {
        addBox(steelMat, ex, 1.35, rear + 0.16, 1.65, 2.6, 0.12);
        addBox(goldMat, ex, 2.82, rear + 0.18, 0.55, 0.18, 0.08);
      }
    } else {
      // Left-wing Frameless Glass Executive Office (独立办公室)
      const glassPart = new THREE.MeshPhysicalMaterial({ color: 0xe0f2fe, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.24, clearcoat: 0.9 });
      const execX = -width / 2 + 2.2;
      addBox(glassPart, execX + 1.55, 1.65, -0.4, 0.04, 3.3, 4.2);
      addBox(darkMetal, execX + 1.55, 3.3, -0.4, 0.08, 0.08, 4.25);
      addBox(darkMetal, execX + 1.55, 0.05, -0.4, 0.08, 0.10, 4.25);
      for (const pz of [-2.45, -0.4, 1.65]) {
        addBox(darkMetal, execX + 1.55, 1.65, pz, 0.07, 3.3, 0.07);
      }
      const execTex = makeCivicCanvasTex(448, 96, (ctx, w, h) => {
        ctx.fillStyle = "#0f172a"; ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "#38bdf8"; ctx.font = "700 28px system-ui"; ctx.textAlign = "center";
        ctx.fillText("🏢 独立办公室 · EXECUTIVE", w / 2, 58);
      });
      addScreen(execTex, execX + 1.62, 2.55, -0.4, 1.85, 0.42, Math.PI / 2);
      // Right-wing Independent Pantry (独立茶水间)
      const panX = width / 2 - 1.15;
      const walnutPantry = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.45 });
      const warmStrip = new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xf59e0b, emissiveIntensity: 1.3 });
      addBox(walnutPantry, panX, 0.46, 0.4, 0.82, 0.92, 3.6);
      addBox(corianMat, panX, 0.95, 0.4, 0.88, 0.06, 3.68);
      addBox(walnutPantry, panX + 0.14, 2.38, 0.4, 0.52, 0.84, 3.6);
      addBox(warmStrip, panX + 0.02, 1.94, 0.4, 0.06, 0.04, 3.4);
      const panTex = makeCivicCanvasTex(384, 84, (ctx, w, h) => {
        ctx.fillStyle = "#291a10"; ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "#fde68a"; ctx.font = "700 28px system-ui"; ctx.textAlign = "center";
        ctx.fillText("☕ 独立茶水间 · PANTRY", w / 2, 54);
      });
      addScreen(panTex, panX - 0.14, 2.95, 0.4, 1.65, 0.36, -Math.PI / 2);
      occupy(0, rear + 2.4, 3.6, 1.55, 0.8);
    }
    const offLight = new THREE.PointLight(0xe0f2fe, 2.5, 26, 1.2);
    offLight.position.set(0, 3.6, 0.5);
    group.add(offLight);
  } else if (layout === "mall" || layout === "market") {
    group.name = layout === "mall" ? "旗舰购物中心中庭（大仟里 / 万象城）" : "盒马鲜生 / 湾区生鲜大卖场";
    // Overhead architectural skylight coves + glowing category/brand fascia boards
    for (const lx of [-width * 0.28, 0, width * 0.28]) {
      addBox(cyanLed, lx, 4.6, 0, 0.24, 0.06, depth - 2.4);
    }
    if (layout === "mall") {
      const brands: Array<[string, string, number, number]> = [
        ["✨ 国际轻奢", "#1e293b", -halfW + 1.8, -3.5],
        ["📱 数码旗舰", "#0c4a6e", -halfW + 1.8, 2.5],
        ["🍽️ 环球美食", "#7c2d12", halfW - 1.8, -3.5],
        ["🎬 IMAX 影城", "#312e81", halfW - 1.8, 2.5],
      ];
      for (const [label, bg, sx, sz] of brands) {
        addBox(corianMat, sx, 0.54, sz, 3.2, 1.08, 1.2);
        addBox(glassMat, sx, 1.65, sz, 3.0, 1.12, 1.05);
        const bTex = makeCivicCanvasTex(384, 96, (ctx, w, h) => {
          ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = "#fde68a"; ctx.font = "800 38px system-ui"; ctx.textAlign = "center";
          ctx.fillText(label, w / 2, 60);
        });
        addScreen(bTex, sx, 2.65, sz + 0.58, 2.8, 0.62);
        occupy(sx, sz, 3.3, 1.3, 2.2);
      }
      // Central atrium water/planter feature island
      addCyl(corianMat, 0, 0.36, 0.2, 2.1, 2.25, 0.72);
      addCyl(cyanLed, 0, 0.75, 0.2, 1.75, 1.75, 0.06);
      occupy(0, 0.2, 4.4, 4.4, 0.9);
    } else {
      // Fresh supermarket refrigerated glass chiller wall + 3 stocked grocery gondolas + checkout lanes
      const mktTex = makeCivicCanvasTex(1024, 144, (ctx, w, h) => {
        ctx.fillStyle = "#064e3b"; ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "#34d399"; ctx.fillRect(0, h - 10, w, 10);
        ctx.fillStyle = "#ffffff"; ctx.font = "800 44px system-ui"; ctx.textAlign = "center";
        ctx.fillText("🥬 鲜果蔬菜  ·  🦞 活鲜水产  ·  🥖 现烤烘焙  ·  🥛 乳品冷链", w / 2, 82);
      });
      addScreen(mktTex, 0, 2.85, rear + 0.22, Math.min(12.0, width * 0.68), 1.05);
      addBox(corianMat, 0, 1.15, rear + 0.45, 9.2, 2.25, 0.65);
      addBox(glassMat, 0, 1.25, rear + 0.80, 8.9, 1.85, 0.05);
      occupy(0, rear + 0.45, 9.2, 0.75, 2.25);
      const aisleColors = [0x16a34a, 0xea580c, 0x0284c7];
      [-4.2, 0, 4.2].forEach((ax, idx) => {
        addBox(steelMat, ax, 0.82, -0.5, 2.4, 1.62, 0.78);
        addBox(new THREE.MeshStandardMaterial({ color: aisleColors[idx]!, roughness: 0.45 }), ax, 1.70, -0.5, 2.45, 0.14, 0.82);
        occupy(ax, -0.5, 2.5, 0.85, 1.75);
      });
      for (const cx of [-2.8, 2.8]) {
        addBox(darkMetal, cx, 0.46, depth / 2 - 2.1, 2.6, 0.92, 0.82);
        addBox(cyanLed, cx + 0.9, 1.12, depth / 2 - 2.1, 0.42, 0.32, 0.06);
        occupy(cx, depth / 2 - 2.1, 2.65, 0.85, 1.1);
      }
    }
    const retailLight = new THREE.PointLight(0xf0f9ff, 2.6, 30, 1.1);
    retailLight.position.set(0, 4.2, 0);
    group.add(retailLight);
  } else if (layout === "szNorthHsr") {
    group.name = "深圳北站 · 宏伟高铁出发大厅";
    // 5 Vaulted Steel-Truss Roof Arches + Cylindrical Columns + Skylight Strips
    for (let i = 0; i < 5; i++) {
      const az = rear + 2.4 + i * ((depth - 4.8) / 4);
      addBox(steelMat, 0, 8.6, az, width - 0.8, 0.38, 0.44);
      addCyl(steelMat, -halfW + 0.6, 4.3, az, 0.34, 0.38, 8.6);
      addCyl(steelMat, halfW - 0.6, 4.3, az, 0.34, 0.38, 8.6);
      addBox(cyanLed, 0, 8.84, az + 1.35, width - 4.2, 0.12, 1.15);
    }
    // Giant High-Res LED HSR Departure Board
    const boardW = Math.min(14.0, width * 0.56);
    addBox(darkMetal, 0, 5.4, rear + 0.26, boardW, 2.65, 0.18);
    const hsrTex = makeCivicCanvasTex(1024, 256, (ctx, w, h) => {
      ctx.fillStyle = "#061224";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#1d4ed8";
      ctx.fillRect(0, 0, w, 52);
      ctx.fillStyle = "#ffffff";
      ctx.font = "800 32px system-ui";
      ctx.fillText("🚄  深圳北站 · 高铁出发信息   SHENZHEN NORTH HSR", 28, 36);
      const rows = [
        ["G6201", "广州南", "09:15", "A2 检票口", "#4ade80", "正在检票"],
        ["G5605", "香港西九龙", "09:28", "A5 检票口", "#38bdf8", "候车中"],
        ["G6032", "珠海 · 拱北", "09:40", "A7 检票口", "#4ade80", "正在检票"],
        ["D7552", "惠州北 / 东莞", "09:55", "A8 检票口", "#facc15", "准点"],
      ];
      rows.forEach(([trainNo, dest, time, gate, col, status], idx) => {
        const y = 94 + idx * 42;
        ctx.fillStyle = "#facc15"; ctx.font = "800 26px monospace"; ctx.fillText(trainNo!, 28, y);
        ctx.fillStyle = "#f8fafc"; ctx.font = "700 25px system-ui"; ctx.fillText(dest!, 165, y);
        ctx.fillStyle = "#cbd5e1"; ctx.font = "700 25px monospace"; ctx.fillText(time!, 455, y);
        ctx.fillStyle = "#38bdf8"; ctx.font = "700 25px system-ui"; ctx.fillText(gate!, 605, y);
        ctx.fillStyle = col!; ctx.font = "800 25px system-ui"; ctx.fillText(status!, 835, y);
      });
    });
    addScreen(hsrTex, 0, 5.4, rear + 0.37, boardW - 0.5, 2.35);

    // Glass-Balustrade Mezzanine Galleries
    for (const sx of [-halfW + 2.2, halfW - 2.2]) {
      addBox(corianMat, sx, 4.2, 0, 3.6, 0.24, depth - 3.0);
      addBox(glassMat, sx + (sx < 0 ? 1.75 : -1.75), 4.85, 0, 0.06, 1.12, depth - 3.0);
      addBox(steelMat, sx + (sx < 0 ? 1.75 : -1.75), 5.42, 0, 0.09, 0.06, depth - 3.0);
    }
    // 8 Brushed-Steel Automatic HSR Ticket Turnstile Gates (A1-A8)
    for (let i = 0; i < 8; i++) {
      const gx = -8.4 + i * 2.4;
      addBox(steelMat, gx, 0.56, rear + 3.2, 0.34, 1.12, 1.42);
      addBox(greenLed, gx, 1.14, rear + 3.65, 0.22, 0.04, 0.26);
      if (i < 7) addBox(glassMat, gx + 1.2, 0.64, rear + 3.2, 1.55, 0.72, 0.04);
      occupy(gx, rear + 3.2, 0.45, 1.45, 1.25);
    }
    // Ergonomic Stainless Waiting Bench Islands
    for (const bx of [-5.2, 5.2]) {
      for (const bz of [-1.2, 2.2, 5.4]) {
        addBox(steelMat, bx, 0.22, bz, 4.1, 0.10, 0.16);
        for (const ox of [-1.5, -0.5, 0.5, 1.5]) {
          addBox(blueSeatMat, bx + ox, 0.44, bz, 0.78, 0.10, 0.54);
          addBox(blueSeatMat, bx + ox, 0.74, bz - 0.26, 0.78, 0.50, 0.09, -0.14);
        }
        occupy(bx, bz, 4.3, 1.05, 0.95);
      }
    }
    // Central HSR Service Island + Miniature Fuxing CR400AF Display Model
    addBox(blueSeatMat, 0, 0.52, 1.8, 3.4, 1.04, 2.2);
    addBox(corianMat, 0, 1.08, 1.8, 3.6, 0.10, 2.4);
    addBox(corianMat, 0, 1.32, 1.8, 2.4, 0.26, 0.32); // CR400AF scale body
    addBox(redCrossMat, 0, 1.32, 1.97, 2.2, 0.06, 0.02);
    addBox(glassMat, 0, 1.38, 1.8, 2.65, 0.46, 0.58);
    occupy(0, 1.8, 3.6, 2.4, 1.35);
    const hsrLight = new THREE.PointLight(0xe0f2fe, 2.8, 34, 1.1);
    hsrLight.position.set(0, 7.6, 0);
    group.add(hsrLight);
  } else if (layout === "baoanAirportT3") {
    group.name = "深圳宝安国际机场 · T3 大飞鱼航站楼";
    // Iconic White Honeycomb Diagrid Skylight Ceiling (大飞鱼蜂窝穹顶)
    for (let ix = -3; ix <= 3; ix++) {
      for (let iz = -2; iz <= 2; iz++) {
        addBox(corianMat, ix * 3.8, 9.2, iz * 3.8, 3.4, 0.22, 0.32);
        addBox(corianMat, ix * 3.8, 9.2, iz * 3.8, 0.32, 0.22, 3.4);
        addBox(cyanLed, ix * 3.8 + 1.8, 9.35, iz * 3.8 + 1.8, 1.55, 0.10, 1.55);
      }
    }
    // 4 Sculptural Fluted White Tree-Like Air-Conditioning Cones (T3 标志性白色树形空调柱)
    for (const [tx, tz] of [[-9.5, -4.5], [9.5, -4.5], [-9.5, 4.5], [9.5, 4.5]] as const) {
      addCyl(corianMat, tx, 2.3, tz, 0.72, 0.52, 4.6);
      addCyl(corianMat, tx, 5.2, tz, 1.55, 0.72, 1.5);
      addCyl(cyanLed, tx, 6.05, tz, 1.62, 1.62, 0.16);
      occupy(tx, tz, 1.35, 1.35, 5.0);
    }
    // Giant International Flight Information Board
    const fidsW = Math.min(15.0, width * 0.54);
    addBox(darkMetal, 0, 5.8, rear + 0.28, fidsW, 2.55, 0.20);
    const fidsTex = makeCivicCanvasTex(1024, 256, (ctx, w, h) => {
      ctx.fillStyle = "#061426";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#0284c7";
      ctx.fillRect(0, 0, w, 52);
      ctx.fillStyle = "#ffffff";
      ctx.font = "800 32px system-ui";
      ctx.fillText("✈  深圳宝安国际机场 T3 · 航班动态   FLIGHT DEPARTURES", 28, 36);
      const flights = [
        ["ZH9101", "大湾区空中观光", "10:15", "303 登机口", "#4ade80", "正在登机"],
        ["CA1304", "北京首都 PEK", "10:40", "304 登机口", "#38bdf8", "值机开放"],
        ["CZ3558", "上海虹桥 SHA", "11:05", "312 登机口", "#facc15", "准点"],
        ["CX788", "香港 / 国际中转", "11:30", "318 登机口", "#38bdf8", "准点"],
      ];
      flights.forEach(([fn, dest, tm, gt, col, st], idx) => {
        const y = 94 + idx * 42;
        ctx.fillStyle = "#facc15"; ctx.font = "800 26px monospace"; ctx.fillText(fn!, 28, y);
        ctx.fillStyle = "#f8fafc"; ctx.font = "700 25px system-ui"; ctx.fillText(dest!, 170, y);
        ctx.fillStyle = "#cbd5e1"; ctx.font = "700 25px monospace"; ctx.fillText(tm!, 465, y);
        ctx.fillStyle = "#38bdf8"; ctx.font = "700 25px system-ui"; ctx.fillText(gt!, 600, y);
        ctx.fillStyle = col!; ctx.font = "800 25px system-ui"; ctx.fillText(st!, 835, y);
      });
    });
    addScreen(fidsTex, 0, 5.8, rear + 0.40, fidsW - 0.5, 2.25);

    // 3 Curved Check-in Islands (A / B / C 值机岛 + 行李传送带)
    (["A 岛 · 国内值机", "B 岛 · 港澳台/国际", "C 岛 · 头等舱/VIP"] as const).forEach((label, idx) => {
      const ix = -7.2 + idx * 7.2;
      addBox(corianMat, ix, 0.52, -2.5, 3.9, 1.04, 1.65);
      addBox(cyanLed, ix, 1.07, -2.5, 4.02, 0.08, 1.78);
      addBox(darkMetal, ix, 0.26, -4.1, 3.5, 0.48, 0.88);
      const islandTex = makeCivicCanvasTex(512, 96, (ctx, w, h) => {
        ctx.fillStyle = "#0c4a6e"; ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "#38bdf8"; ctx.fillRect(0, h - 10, w, 10);
        ctx.fillStyle = "#ffffff"; ctx.font = "800 42px system-ui"; ctx.textAlign = "center";
        ctx.fillText(label, w / 2, 60);
      });
      addScreen(islandTex, ix, 2.95, -2.5, 3.1, 0.56);
      occupy(ix, -2.5, 4.0, 2.4, 1.2);
    });
    // Luxury Duty-Free Boutique Showcases
    for (const dx of [-5.8, 5.8]) {
      addBox(darkMetal, dx, 0.56, 4.6, 4.4, 1.12, 1.4);
      addBox(goldMat, dx, 1.18, 4.6, 4.45, 0.12, 1.45);
      addBox(glassMat, dx, 1.72, 4.6, 4.2, 0.96, 1.22);
      occupy(dx, 4.6, 4.5, 1.5, 1.4);
    }
    // Arched Security Screening Portals
    for (const sx of [-3.2, 0, 3.2]) {
      addBox(steelMat, sx - 0.72, 1.3, rear + 2.4, 0.18, 2.6, 0.56);
      addBox(steelMat, sx + 0.72, 1.3, rear + 2.4, 0.18, 2.6, 0.56);
      addBox(cyanLed, sx, 2.58, rear + 2.4, 1.62, 0.18, 0.58);
    }
    const t3Light = new THREE.PointLight(0xe0f7ff, 2.8, 36, 1.1);
    t3Light.position.set(0, 8.2, 0);
    group.add(t3Light);
  } else if (layout === "villaResort" || layout === "villaGlass") {
    const isGlass = layout === "villaGlass";
    group.name = isGlass ? "通透玻璃幕墙别墅大厅" : "度假泳池别墅会客厅";
    const walnutMat = new THREE.MeshStandardMaterial({ color: isGlass ? 0x5c371d : 0x8d633b, roughness: 0.42, metalness: 0.06 });
    const mullionMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.28, metalness: 0.72 });
    const stuccoMat = new THREE.MeshStandardMaterial({ color: 0xe8dfd1, roughness: 0.72, metalness: 0.02 });
    const rugMat = new THREE.MeshStandardMaterial({ color: isGlass ? 0x2c353f : 0xd8cbb8, roughness: 0.92, metalness: 0.0 });
    const glassPaneMat = new THREE.MeshPhysicalMaterial({
      color: isGlass ? 0xbae6fd : 0xe0f2fe,
      roughness: 0.06,
      metalness: 0.12,
      transparent: true,
      opacity: isGlass ? 0.26 : 0.20,
      clearcoat: 0.95,
    });
    const warmCove = new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xf59e0b, emissiveIntensity: 1.35, roughness: 0.2 });
    // Architectural area rug
    addBox(rugMat, 0, 0.02, 0.9, 4.8, 0.03, 3.2);
    if (isGlass) {
      // 3F Glass Curtain-Wall Villa: full-height steel mullions + cantilevered walnut eaves (胡桃木挑檐) + floating mezzanine gallery
      for (let mx = -width * 0.42; mx <= width * 0.42; mx += 1.65) {
        addBox(mullionMat, mx, 1.95, rear + 0.14, 0.08, 3.85, 0.12);
      }
      for (const my of [0.12, 1.95, 3.72]) {
        addBox(mullionMat, 0, my, rear + 0.14, width * 0.86, 0.09, 0.14);
      }
      addBox(glassPaneMat, 0, 1.95, rear + 0.10, width * 0.84, 3.6, 0.03);
      // Cantilevered Walnut Timber Eaves overhead (胡桃木挑檐)
      addBox(walnutMat, 0, 3.68, rear + 0.95, width * 0.88, 0.18, 1.85);
      addBox(warmCove, 0, 3.57, rear + 1.55, width * 0.80, 0.04, 0.08);
      // Floating 2F Steel-and-Walnut Mezzanine Gallery along the left wing
      addBox(walnutMat, -width * 0.28, 2.55, rear + 1.25, width * 0.36, 0.16, 2.2);
      addBox(glassPaneMat, -width * 0.28, 3.08, rear + 2.32, width * 0.36, 0.92, 0.04);
      addBox(mullionMat, -width * 0.28, 3.54, rear + 2.32, width * 0.36, 0.05, 0.06);
    } else {
      // 2F Resort Villa: stucco feature wall + floating walnut & glass 2F staircase + rooftop terrace loft + garage view window
      addBox(stuccoMat, 0, 1.85, rear + 0.14, width * 0.52, 2.9, 0.12);
      addBox(warmCove, 0, 3.35, rear + 0.22, width * 0.48, 0.05, 0.08);
      // Floating walnut 2F staircase climbing along the left-rear wall
      for (let st = 0; st < 10; st++) {
        const sy = 0.24 + st * 0.24;
        const sx = -width / 2 + 0.72 + st * 0.28;
        addBox(walnutMat, sx, sy, rear + 0.72, 0.30, 0.07, 1.05);
      }
      // 2F Mezzanine Terrace Loft with glass railing & pergola beams
      addBox(walnutMat, -width / 2 + 4.3, 2.58, rear + 1.05, 3.2, 0.16, 1.9);
      addBox(glassPaneMat, -width / 2 + 4.3, 3.08, rear + 1.98, 3.2, 0.88, 0.04);
      addBox(mullionMat, -width / 2 + 4.3, 3.52, rear + 1.98, 3.2, 0.05, 0.06);
      // Right-wing Independent Garage Glass Showcase Window (独立车库窗景)
      addBox(mullionMat, width / 2 - 0.14, 1.45, 0.8, 0.10, 2.5, 3.2);
      addBox(glassPaneMat, width / 2 - 0.10, 1.45, 0.8, 0.04, 2.35, 3.05);
    }
    occupy(0, rear + 1.4, 2.6, 1.2, 1.0);
    const villaLight = new THREE.PointLight(0xfff4e0, 2.2, 24, 1.2);
    villaLight.position.set(0, 3.4, 0.5);
    group.add(villaLight);
  } else {
    group.name = "深圳地铁 · 超级枢纽换乘站厅";
    // Color-coded illuminated transfer beams (Line 1 Green, Line 4 Red, Line 11 Purple)
    const beamColors = [0x16a34a, 0xdc2626, 0x7c3aed];
    [-width * 0.28, 0, width * 0.28].forEach((bx, idx) => {
      const bm = new THREE.MeshStandardMaterial({ color: beamColors[idx]!, emissive: beamColors[idx]!, emissiveIntensity: 1.1, roughness: 0.25 });
      addBox(bm, bx, 4.6, 0, 0.42, 0.42, depth - 2.0);
    });
    // Central glass-walled Customer Service Center
    addBox(tealMat, 0, 0.55, 1.2, 3.2, 1.1, 2.4);
    addBox(corianMat, 0, 1.14, 1.2, 3.35, 0.08, 2.55);
    addBox(glassMat, 0, 1.80, 1.2, 3.1, 1.24, 2.3);
    addBox(cyanLed, 0, 2.46, 1.2, 3.25, 0.10, 2.42);
    occupy(0, 1.2, 3.3, 2.5, 2.4);
    // 6 Modern Ticket Vending Machines
    for (let i = 0; i < 6; i++) {
      const mz = -4.5 + i * 1.8;
      addBox(steelMat, -width * 0.44, 1.05, mz, 0.65, 2.1, 0.95);
      addBox(cyanLed, -width * 0.44 + 0.34, 1.28, mz, 0.04, 0.52, 0.62);
      occupy(-width * 0.44, mz, 0.75, 1.0, 2.1);
    }
    // 8 Brushed-Steel Metro Fare Gates with glowing emerald tap pads & glass wings
    for (let i = 0; i < 8; i++) {
      const gx = -7.0 + i * 2.0;
      addBox(steelMat, gx, 0.52, rear + 3.0, 0.32, 1.04, 1.28);
      addBox(greenLed, gx, 1.06, rear + 3.4, 0.22, 0.04, 0.26);
      if (i < 7) addBox(glassMat, gx + 1.0, 0.62, rear + 3.0, 1.35, 0.68, 0.04);
      occupy(gx, rear + 3.0, 0.4, 1.3, 1.15);
    }
    const hubLight = new THREE.PointLight(0xe0f2fe, 2.4, 28, 1.2);
    hubLight.position.set(0, 4.1, 0);
    group.add(hubLight);
  }
  return { mesh: group, obstacles };
}

export function placeCommercialInterior(layout: CommercialLayout, width: number, depth: number) {
  const BLENDER_PACK_INTERIORS: Partial<Record<CommercialLayout, { url: string; label: string; bw: number; bd: number; lightHex: number }>> = {
    worldTheater: { url: "./models/world/interiors/gba-concert-arena.glb?v=3", label: "世界之窗 · 环球演艺室内大剧场", bw: 38, bd: 32, lightHex: 0x38bdf8 },
    concertArena: { url: "./models/world/interiors/gba-concert-arena.glb?v=3", label: "大湾区室内演唱会体育馆 · Blender 实景场馆", bw: 38, bd: 32, lightHex: 0x38bdf8 },
    villageRental: { url: "./models/world/interiors/gba-village-rental.glb?v=3", label: "城中村出租屋 · Blender 合批实景", bw: 8.4, bd: 7.4, lightHex: 0xfff4e0 },
    recycleStation: { url: "./models/world/interiors/gba-recycle-station.glb?v=3", label: "社区废品回收站 · 称重打包点", bw: 14.4, bd: 10.4, lightHex: 0xe0f2fe },
    secondhandWarehouse: { url: "./models/world/interiors/gba-secondhand-warehouse.glb?v=3", label: "二手家具家电回收翻新仓库", bw: 16.4, bd: 12.4, lightHex: 0xfef3c7 },
    daipaidongKitchen: { url: "./models/world/interiors/gba-daipaidong-kitchen.glb?v=3", label: "大排档猛火后厨 · 四眼猛火灶", bw: 12.4, bd: 9.4, lightHex: 0xffedd5 },
    milkTeaShop: { url: "./models/world/interiors/gba-milktea-shop.glb?v=3", label: "手打柠檬茶 / 奶茶店实景", bw: 10.4, bd: 8.4, lightHex: 0xfef9c3 },
    barberShop: { url: "./models/world/interiors/gba-barber-shop.glb?v=3", label: "城中村理发店 · Tony 造型工坊", bw: 10.0, bd: 8.4, lightHex: 0xfff1f2 },
    erClinic: { url: "./models/world/interiors/gba-er-clinic.glb?v=4", label: "港大深圳医院 · 旗舰门诊与急诊抢救大厅", bw: 24.4, bd: 16.4, lightHex: 0xe0f2fe },
    metroHubHall: { url: "./models/world/interiors/gba-metro-station.glb?v=4", label: "深圳之眼 · 超级地铁枢纽站厅与站台", bw: 30.4, bd: 18.4, lightHex: 0xe0f2fe },
    szNorthHsr: { url: "./models/world/interiors/gba-hsr-station.glb?v=4", label: "深圳北站 / 西九龙 · 高铁出发大厅与复兴号站台", bw: 36.4, bd: 24.4, lightHex: 0xe0f2fe },
    baoanAirportT3: { url: "./models/world/interiors/gba-airport-terminal.glb?v=4", label: "大飞鱼国际航站楼 · 蜂窝穹顶与值机岛", bw: 38.4, bd: 26.4, lightHex: 0xe0f2fe },
    airportGates: { url: "./models/world/interiors/gba-airport-gates.glb?v=3", label: "机场多口候机厅（G1–G6 登机口）", bw: 38.4, bd: 18.4, lightHex: 0xe0f2fe },
    airportApron: { url: "./models/world/interiors/gba-airport-apron.glb?v=3", label: "国际机场停机坪（多架客机 + 摆渡接驳车）", bw: 46.4, bd: 36.4, lightHex: 0xfef3c7 },
    clinic: { url: "./models/world/interiors/gba-er-clinic.glb?v=4", label: "港大深圳医院 · 旗舰门诊与急诊抢救大厅", bw: 24.4, bd: 16.4, lightHex: 0xe0f2fe },
    mall: { url: "./models/world/interiors/gba-flagship-mall.glb?v=1", label: "万象城 / K11 级双层挑空玻璃穹顶旗舰商场", bw: 34.4, bd: 24.4, lightHex: 0xfef3c7 },
    cinema: { url: "./models/world/interiors/gba-imax-cinema.glb?v=1", label: "万达 IMAX 激光巨幕旗舰影厅", bw: 24.4, bd: 22.4, lightHex: 0x38bdf8 },
    macauCasinoHall: { url: "./models/world/interiors/gba-macau-casino.glb?v=1", label: "澳门威尼斯人 / 永利皇宫级鎏金娱乐场大厅", bw: 32.4, bd: 24.4, lightHex: 0xfde68a },
    policeStation: { url: "./models/world/interiors/gba-police-station.glb?v=1", label: "公安局 110 接警指挥大厅与刑侦拘留区", bw: 18.4, bd: 14.4, lightHex: 0xe0f2fe },
    courthouse: { url: "./models/world/interiors/gba-courthouse.glb?v=1", label: "湾区高等法院庄严审判庭", bw: 20.4, bd: 16.4, lightHex: 0xfef3c7 },
    universityCampus: { url: "./models/world/interiors/gba-university-hall.glb?v=4", label: "港大 / 清华研究生院级阶梯大礼堂", bw: 24.4, bd: 18.4, lightHex: 0xfef9c3 },
    classroom: { url: "./models/world/interiors/gba-university-hall.glb?v=4", label: "名校木格栅阶梯大礼堂 & 教学楼", bw: 24.4, bd: 18.4, lightHex: 0xfef9c3 },
    bankHall: { url: "./models/world/interiors/gba-civic-hall.glb?v=1", label: "湾区政务服务中心 & 银行大厅", bw: 20.4, bd: 14.4, lightHex: 0xe0f2fe },
    fireStation: { url: "./models/world/interiors/gba-fire-station.glb?v=1", label: "119 湾区消防特勤站车库与接警室", bw: 22.4, bd: 16.4, lightHex: 0xffedd5 },
    library: { url: "./models/world/interiors/gba-library-museum.glb?v=1", label: "湾区现代图书馆 & 非遗博物馆展厅", bw: 20.4, bd: 15.4, lightHex: 0xfef3c7 },
    borderPort: { url: "./models/world/interiors/gba-border-port.glb?v=1", label: "深港/珠澳口岸出入境通关大厅", bw: 22.4, bd: 14.4, lightHex: 0xe0f2fe },
  };
  const packSpec = BLENDER_PACK_INTERIORS[layout];
  if (packSpec) {
    const group = new THREE.Group();
    group.name = packSpec.label;
    const obstacles: InteriorFixture[] = [];
    const sx = Math.max(0.42, Math.min(1.0, (width - 0.6) / packSpec.bw));
    const sz = Math.max(0.42, Math.min(1.0, (depth - 0.6) / packSpec.bd));
    const sy = Math.min(sx, sz);
    const keyLight = new THREE.PointLight(packSpec.lightHex, 2.8, Math.max(width, depth) * 1.4, 1.1);
    keyLight.position.set(0, Math.max(3.2, 6.5 * sy), 0);
    group.add(keyLight);
    if (typeof window !== "undefined") {
      createGLTFLoader().load(
        packSpec.url,
        (gltf) => {
          gltf.scene.scale.set(sx, sy, sz);
          gltf.scene.traverse((c) => {
            if ((c as THREE.Mesh).isMesh) {
              c.castShadow = false;
              c.receiveShadow = true;
            }
          });
          group.add(gltf.scene);
        },
        undefined,
        (err) => console.warn(`[commercialInteriors] Failed to load ${packSpec.url}:`, err),
      );
    }
    return { mesh: group, obstacles };
  }
  if (
    layout === "clinic" ||
    layout === "szNorthHsr" ||
    layout === "baoanAirportT3" ||
    layout === "metroHubHall" ||
    layout === "mall" ||
    layout === "market" ||
    layout === "cafe" ||
    layout === "restaurant" ||
    layout === "techOffice" ||
    layout === "officeLobby" ||
    layout === "villaResort" ||
    layout === "villaGlass"
  ) {
    return buildHighResCivicInterior(layout, width, depth);
  }
  const parts: { position: [number, number, number]; scale: [number, number, number]; color: number }[] = [];
  const obstacles: InteriorFixture[] = [];
  const add = (x: number, y: number, z: number, w: number, h: number, d: number, color: number) =>
    parts.push({ position: [x, y, z], scale: [w, h, d], color });
  const occupy = (x: number, z: number, w: number, d: number, h: number) => obstacles.push({ x, z, w, d, h });
  const rear = -depth / 2;
  const counter = (x: number, z: number) => {
    add(x, 0.51, z, 3.55, 1.02, 0.85, 0x637169);
    add(x, 1.07, z, 3.66, 0.1, 0.96, 0xc5bbab);
    add(x + 0.83, 1.27, z - 0.1, 0.43, 0.29, 0.1, 0x354645);
    occupy(x, z, 3.66, 0.96, 1.13);
  };

  const layoutName: string = layout;
  if (layoutName === "cafe") {
    // Real PBR GLBs (bar_counter_wood, espresso_machine, cake_display, pos_register, diner_booth, cafe_table_set)
    // render the furniture; keep only the rear backlit menu board + bar collision volume so nothing clips.
    add(0.6, 2.35, rear + 0.14, 4.6, 0.82, 0.08, 0x1e2c36);
    occupy(0.6, rear + 1.65, 3.7, 0.98, 1.1);
  } else if (layout === "barLounge") {
    // Warm backlit lounge accent wall behind back_bar_bottles.glb & bar_counter_wood.glb
    add(0, 2.3, rear + 0.12, 5.2, 0.22, 0.08, 0xf59e0b);
    occupy(0, rear + 1.85, 4.5, 1.05, 1.1);
  } else if (layoutName === "techOffice") {
    // Sleek tech-park corporate logo wall accent behind conference_table.glb & whiteboard.glb (zero clipping)
    add(0, 2.55, rear + 0.12, 4.4, 0.28, 0.08, 0x0ea5e9);
    occupy(0, rear + 2.4, 3.6, 1.55, 0.8);
  } else if (layout === "styleNordic" || layout === "styleLuxury" || layout === "styleIndustrial" || layout === "styleJapanese" || layout === "styleChinese") {
    // Curated home-designer interior style feature wall & area rug (zero clipping with PBR GLB furniture)
    const wallAccent = layout === "styleNordic" ? 0xe8d5b7
      : layout === "styleLuxury" ? 0x525866
      : layout === "styleIndustrial" ? 0x4b5563
      : layout === "styleJapanese" ? 0xdccbb2
      : 0x6b3a24;
    const rugColor = layout === "styleNordic" ? 0xeae2d6
      : layout === "styleLuxury" ? 0x3b4252
      : layout === "styleIndustrial" ? 0x52525b
      : layout === "styleJapanese" ? 0xc8b89a
      : 0x8b2e2e;
    add(0, 1.65, rear + 0.12, width * 0.56, 2.4, 0.08, wallAccent);
    add(-1.1, 0.02, 1.35, 4.0, 0.03, 2.7, rugColor);
  } else if (layout === "convenienceStore") {
    // 24H 7-Eleven / 美宜佳: glowing tri-color fascia strip + oden hot-food counter
    add(0, 2.65, rear + 0.12, width * 0.78, 0.22, 0.08, 0x16a34a);
    add(0, 2.42, rear + 0.12, width * 0.78, 0.14, 0.08, 0xf97316);
    add(-2.4, 0.48, rear + 1.5, 2.2, 0.96, 0.82, 0xf5f5f4);
    occupy(-2.4, rear + 1.5, 2.3, 0.88, 1.0);
  } else if (layout === "borderPort") {
    // 深港跨境口岸联检大厅: 4 e-Channel automated immigration gates + blue header sign
    add(0, 2.85, rear + 0.14, width * 0.75, 0.55, 0.1, 0x0f4c81);
    for (const gx of [-3.3, -1.1, 1.1, 3.3]) {
      add(gx, 0.62, 0.2, 0.32, 1.24, 1.85, 0xcbd5e1);
      add(gx + 0.52, 0.55, 0.2, 0.68, 0.92, 0.06, 0x38bdf8); // glass gate leaf
      occupy(gx, 0.2, 0.42, 1.9, 1.3);
    }
  } else if (layout === "nightMarketDiner") {
    // 城中村大排档 / 潮汕牛肉火锅店: warm neon signboard + open slicing counter
    add(0, 2.55, rear + 0.12, 5.2, 0.52, 0.1, 0xdc2626);
    add(0, 2.55, rear + 0.18, 4.4, 0.24, 0.05, 0xfacc15);
    occupy(0, rear + 1.55, 4.2, 0.98, 1.1);
  } else if (layout === "barberFashion") {
    // 理发店 & 潮牌买手店: 3 illuminated mirror styling stations + clothing rack wall
    for (const mx of [-3.0, 0, 3.0]) {
      add(mx, 1.55, rear + 0.14, 1.25, 1.65, 0.06, 0xdbeafe);
      add(mx, 0.72, rear + 0.52, 1.35, 0.1, 0.55, 0x1e293b);
      occupy(mx, rear + 0.52, 1.4, 0.6, 0.9);
    }
    // Clothing display rails along left wall
    add(-width / 2 + 0.55, 1.35, 1.2, 0.12, 0.08, 3.8, 0xd4af37);
    add(-width / 2 + 0.55, 0.72, 1.2, 0.55, 1.25, 3.4, 0x334155);
    occupy(-width / 2 + 0.55, 1.2, 0.65, 3.6, 1.5);
  } else if (layout === "carShowroom") {
    // 汽车 4S 店 & 改装车库: illuminated circular showroom turntable + brand header + lift pillars
    add(0, 0.12, 0.4, 5.4, 0.24, 5.4, 0x1e293b);
    add(0, 0.25, 0.4, 5.1, 0.04, 5.1, 0x38bdf8);
    // Stylized GT display coupe silhouette on the turntable
    add(0, 0.72, 0.4, 2.0, 0.62, 4.4, 0xe11d48);
    add(0, 1.18, 0.25, 1.68, 0.42, 2.1, 0x0f172a);
    occupy(0, 0.4, 2.2, 4.6, 1.45);
    add(0, 2.95, rear + 0.14, 6.4, 0.45, 0.1, 0x0ea5e9);
  } else if (layout === "esportsLounge") {
    // 电竞网吧 & 桌球棋牌室: pool table (green felt) + RGB neon strip + mahjong table
    add(0, 2.55, rear + 0.12, 6.2, 0.22, 0.08, 0xa855f7);
    // Billiards / Pool table
    add(3.0, 0.42, 1.6, 1.45, 0.84, 2.55, 0x3f2e21);
    add(3.0, 0.86, 1.6, 1.3, 0.06, 2.38, 0x15803d);
    occupy(3.0, 1.6, 1.55, 2.65, 0.92);
    // Automatic mahjong table
    add(-3.0, 0.4, 1.8, 1.1, 0.78, 1.1, 0x1e3a5f);
    add(-3.0, 0.8, 1.8, 0.96, 0.04, 0.96, 0x16a34a);
    occupy(-3.0, 1.8, 1.2, 1.2, 0.85);
  } else if (layout === "bankHall") {
    // 银行网点 & 政务大厅: glass teller counter + 3 ATM kiosks + queue header
    add(0, 0.52, rear + 1.5, 6.8, 1.04, 0.88, 0x1e3a5f);
    add(0, 1.52, rear + 1.5, 6.8, 0.96, 0.06, 0xbae6fd);
    occupy(0, rear + 1.5, 6.9, 0.95, 2.0);
    for (const ax of [-4.2, -3.1]) {
      add(ax, 0.95, 1.6, 0.72, 1.9, 0.65, 0x0f172a);
      add(ax, 1.28, 1.94, 0.45, 0.34, 0.04, 0x38bdf8);
      occupy(ax, 1.6, 0.8, 0.72, 1.9);
    }
  } else if (layout === "undergroundParking") {
    // 地下停车场 & 超充站: 4 EV supercharger stalls + yellow/black columns + guard booth
    for (const cx of [-4.5, -1.5, 1.5, 4.5]) {
      add(cx, 0.02, rear + 2.4, 2.45, 0.03, 4.8, 0x334155);
      // Glowing green EV supercharger pillar
      add(cx, 0.95, rear + 0.55, 0.42, 1.88, 0.32, 0xf8fafc);
      add(cx, 1.35, rear + 0.72, 0.28, 0.45, 0.04, 0x22c55e);
      occupy(cx, rear + 0.55, 0.55, 0.45, 1.9);
    }
    // Safety concrete pillars
    for (const px of [-5.2, 5.2]) {
      add(px, 1.5, 1.8, 0.62, 3.0, 0.62, 0x64748b);
      add(px, 0.65, 1.8, 0.66, 0.65, 0.66, 0xfacc15);
      occupy(px, 1.8, 0.7, 0.7, 3.0);
    }
  } else if (layoutName === "restaurant") {
    // Cantonese Dim Sum & Roast Goose Tea House (广式茶楼/粤菜餐厅):
    // Illuminated roast meat showcase window, tea counter, round banquet tables, red lanterns
    add(0, 0.55, rear + 1.5, 6.2, 1.1, 0.9, 0x7c3f23);
    add(0, 1.14, rear + 1.5, 6.35, 0.08, 0.98, 0xe8dcc8);
    // Roast meat hanging glass showcase
    add(-1.8, 1.65, rear + 1.5, 2.2, 0.95, 0.75, 0xf7d69c);
    // POS cashier & tea urns
    add(1.9, 1.38, rear + 1.5, 0.55, 0.42, 0.25, 0x222c35);
    occupy(0, rear + 1.5, 6.35, 0.98, 1.2);
    // Decorative lattice wall screen
    add(0, 2.1, rear + 0.14, 7.5, 1.6, 0.08, 0x9e2a2b);
    for (const x of [-3.4, 0, 3.4]) {
      for (const z of [-0.5, 2.4]) {
        // Round dining table + lazy Susan turntable + 4 chairs
        add(x, 0.38, z, 0.72, 0.74, 0.72, 0x6c462f);
        add(x, 0.77, z, 1.45, 0.07, 1.45, 0xede0d4);
        add(x, 0.82, z, 0.75, 0.03, 0.75, 0xd5bdaf);
        occupy(x, z, 1.5, 1.5, 0.85);
        for (const [cx, cz] of [
          [0.98, 0],
          [-0.98, 0],
          [0, 0.98],
          [0, -0.98],
        ] as const) {
          add(x + cx, 0.24, z + cz, 0.42, 0.46, 0.42, 0x9e2a2b);
        }
      }
    }
  } else if (layout === "hotel") {
    // 5-Star GBA Grand Hotel Lobby (五星级酒店大堂):
    // Marble concierge reception desk, golden keycard wall, luggage bellhop cart, luxury lounge sofas & chandelier
    add(0, 0.56, rear + 1.8, 6.4, 1.12, 0.95, 0x3d352e);
    add(0, 1.15, rear + 1.8, 6.6, 0.09, 1.05, 0xf2ece1);
    occupy(0, rear + 1.8, 6.6, 1.05, 1.22);
    // Golden world-clock & hotel crest wall
    add(0, 2.25, rear + 0.16, 7.2, 2.1, 0.12, 0xc9a253);
    // Bellhop brass luggage cart
    add(4.8, 0.65, rear + 2.4, 1.25, 1.25, 0.72, 0xd4af37);
    occupy(4.8, rear + 2.4, 1.3, 0.75, 1.3);
    // Twin VIP waiting lounges
    for (const side of [-1, 1]) {
      const lx = side * 3.8;
      add(lx, 0.34, 1.1, 2.6, 0.68, 0.95, 0x5e503f);
      add(lx, 0.74, 0.7, 2.6, 0.45, 0.18, 0x5e503f);
      add(lx, 0.25, 2.2, 1.4, 0.48, 0.75, 0xd8cfc2);
      occupy(lx, 1.1, 2.65, 0.98, 0.95);
    }
  } else if (layout === "cinema") {
    // IMAX Cinema & Cultural Theatre Auditorium (巨幕影院/剧场厅):
    // Glowing panoramic IMAX screen, stage platform, acoustic wall panels, and tiered plush red cinema seats
    add(0, 2.25, rear + 0.28, width * 0.78, 3.2, 0.14, 0xe8f1f8);
    add(0, 0.25, rear + 1.2, width * 0.82, 0.5, 1.8, 0x22262e);
    occupy(0, rear + 1.2, width * 0.82, 1.8, 0.55);
    const seatColors = [0xa4161a, 0xba181b, 0x660708];
    for (let row = 0; row < 3; row++) {
      const rz = -0.6 + row * 1.65;
      const tierY = row * 0.22;
      if (tierY > 0) {
        add(0, tierY / 2, rz, width * 0.76, tierY, 1.35, 0x2b2d42);
      }
      for (const sx of [-3.6, -1.8, 1.8, 3.6]) {
        add(sx, tierY + 0.28, rz, 1.35, 0.52, 0.62, seatColors[row % seatColors.length]!);
        add(sx, tierY + 0.68, rz + 0.24, 1.35, 0.55, 0.14, seatColors[row % seatColors.length]!);
        occupy(sx, rz, 1.4, 0.68, tierY + 0.95);
      }
    }
  } else if (layoutName === "market") {
    const colors = [0x597c8c, 0xcf9864, 0x87a089, 0xdab878, 0xb86e65, 0xe5dfc6];
    for (const x of [-4.15, 0, 4.15]) {
      for (const z of [rear + 2.3, rear + 5.7]) {
        const shelfWidth = 2.55,
          shelfDepth = 0.78;
        occupy(x, z, shelfWidth, shelfDepth, 1.68);
        add(x, 0.81, z, shelfWidth, 1.62, 0.052, 0x768a91);
        for (const side of [-1, 1]) add(x + side * 1.25, 0.8, z, 0.07, 1.6, shelfDepth, 0x87979b);
        for (let level = 0; level < 4; level++) {
          const y = 0.21 + level * 0.36;
          add(x, y, z, shelfWidth, 0.055, shelfDepth, 0xe2deda);
          add(x, y - 0.012, z + shelfDepth / 2, shelfWidth, 0.044, 0.025, 0xd0a768);
          for (let item = 0; item < 8; item++) {
            const tint = colors[(item + level * 2 + Math.round(Math.abs(x))) % colors.length]!;
            const h = 0.12 + 0.025 * (item % 3);
            const px = x - 1.03 + item * 0.295;
            add(px, y + 0.028 + h / 2, z + 0.19, 0.2, h, 0.19, tint);
            add(px, y + 0.06 + h / 2, z + 0.289, 0.16, 0.034, 0.012, 0xf4dfb5);
          }
        }
      }
    }
    // Refrigerated dairy & drink wall along the back
    add(0, 1.15, rear + 0.38, 7.6, 2.25, 0.58, 0xd6eef8);
    occupy(0, rear + 0.38, 7.6, 0.62, 2.25);
    for (const x of [-2.3, 2.3]) {
      const z = depth / 2 - 2.04;
      add(x, 0.44, z, 2.6, 0.88, 0.78, 0x607882);
      add(x - 0.28, 0.91, z, 1.7, 0.06, 0.74, 0x3f4d52);
      add(x + 1.03, 1.12, z, 0.4, 0.32, 0.1, 0x2a393d);
      occupy(x, z, 2.6, 0.78, 0.96);
    }
  } else if (layout === "classroom") {
    // Smart Blackboard + Teacher Multimedia Podium + Book Lockers + Student Desks
    add(0, 1.96, rear + 0.19, 5.6, 1.43, 0.09, 0x294c43);
    add(0, 1.96, rear + 0.25, 2.4, 1.18, 0.05, 0xd8f3dc);
    add(0, 1.22, rear + 0.22, 5.7, 0.06, 0.18, 0xb9c2bc);
    // Teacher podium & computer
    add(-2.8, 0.54, rear + 1.35, 1.35, 1.08, 0.68, 0x7f5539);
    occupy(-2.8, rear + 1.35, 1.4, 0.72, 1.1);
    for (const x of [-3.5, -1.26, 1.26, 3.5]) {
      for (const z of [-1.4, 0.35, 2.1]) {
        add(x, 0.69, z, 1.15, 0.075, 0.59, 0xbfa180);
        for (const side of [-1, 1]) add(x + side * 0.48, 0.36, z, 0.067, 0.66, 0.5, 0x5d737b);
        add(x, 0.42, z + 0.66, 0.43, 0.075, 0.42, 0x879a9d);
        add(x, 0.65, z + 0.85, 0.43, 0.42, 0.06, 0x879a9d);
        add(x, 0.22, z + 0.66, 0.12, 0.44, 0.26, 0x6d8085);
        occupy(x, z, 1.15, 0.59, 0.73);
        occupy(x, z + 0.66, 0.43, 0.42, 0.87);
      }
    }
  } else if (layout === "hkChaChaanTeng") {
    // Hong Kong Retro Cha Chaan Teng (冰室): emerald wainscot, crimson vinyl booths, milk-tea counter & pastry case
    add(0, 1.05, rear + 0.18, 10.6, 2.1, 0.12, 0x166534); // Classic emerald green tile back wall
    add(0, 2.25, rear + 0.24, 5.4, 0.72, 0.08, 0xfef3c7); // Illuminated Cantonese menu board
    add(0, 0.54, rear + 1.25, 5.8, 1.08, 0.86, 0xd4d4d8); // Stainless steel milk-tea & pineapple-bun bar
    add(-1.9, 1.26, rear + 1.25, 1.45, 0.44, 0.62, 0xfbbf24); // Warm golden pastry showcase
    add(1.6, 1.32, rear + 1.25, 0.78, 0.56, 0.52, 0x94a3b8); // Silk-stocking milk tea urns
    occupy(0, rear + 1.25, 5.8, 0.86, 1.35);
    // Retro crimson booths (卡座) & marble tables on left & right walls
    for (const side of [-1, 1]) {
      const bx = side * 3.65;
      for (const bz of [-1.2, 1.35]) {
        add(bx, 0.72, bz, 1.65, 0.08, 0.92, 0xf1f5f9); // Marble tabletop
        add(bx, 0.36, bz, 0.22, 0.70, 0.22, 0x334155);
        add(bx, 0.44, bz - 0.76, 1.65, 0.88, 0.48, 0x991b1b); // Crimson vinyl booth bench
        add(bx, 0.44, bz + 0.76, 1.65, 0.88, 0.48, 0x991b1b);
        occupy(bx, bz, 1.72, 2.02, 0.95);
      }
    }
  } else if (layout === "gzDimSumHall") {
    // Guangzhou Xiguan Dim Sum Teahouse (西关早茶楼): Manchu stained-glass screen, red lacquer columns, round rosewood banquet tables & bamboo steamers
    add(0, 1.85, rear + 0.18, 9.6, 3.2, 0.14, 0x7c2d12); // Carved teak wood wall
    for (const wx of [-3.4, -1.7, 0, 1.7, 3.4]) {
      add(wx, 2.05, rear + 0.27, 1.18, 1.65, 0.06, wx === 0 ? 0xf59e0b : Math.abs(wx) > 2 ? 0x0284c7 : 0x16a34a); // Stained-glass Manchu windows (满洲窗)
    }
    for (const px of [-4.6, 4.6]) {
      for (const pz of [-2.0, 1.8]) {
        add(px, 1.9, pz, 0.42, 3.8, 0.42, 0x991b1b); // Red lacquer Lingnan columns
        occupy(px, pz, 0.48, 0.48, 3.8);
      }
    }
    // Round dim-sum banquet tables with white cloths & stacked bamboo steamer baskets
    for (const [tx, tz] of [[-2.3, -1.2], [2.3, -1.2], [-2.3, 1.7], [2.3, 1.7]] as const) {
      add(tx, 0.76, tz, 1.85, 0.09, 1.85, 0xf8fafc); // Crisp white banquet tablecloth
      add(tx, 0.38, tz, 0.48, 0.74, 0.48, 0x5c2d18);
      add(tx - 0.32, 0.92, tz - 0.18, 0.34, 0.24, 0.34, 0xd6b072); // Bamboo dim sum steamers
      add(tx + 0.28, 0.96, tz + 0.22, 0.34, 0.32, 0.34, 0xd6b072);
      add(tx, 0.90, tz, 0.24, 0.22, 0.24, 0x0f766e); // Ceramic Kung Fu teapot
      occupy(tx, tz, 1.92, 1.92, 1.0);
    }
  } else if (layout === "macauCasinoHall") {
    // Macau Grand Casino Hall (澳门娱乐场大厅): gold-trimmed marble columns, crimson velvet carpet, emerald felt gaming tables & VIP cashier
    add(0, 0.03, 0, 10.8, 0.06, 9.2, 0x7f1d1d); // Crimson velvet carpet
    add(0, 1.45, rear + 0.28, 6.2, 2.7, 0.22, 0xd97706); // Grand gilded VIP cashier & backdrop
    add(0, 0.56, rear + 1.25, 5.2, 1.12, 0.78, 0x1e1b4b);
    occupy(0, rear + 1.25, 5.2, 0.85, 1.2);
    for (const px of [-4.6, 4.6]) {
      for (const pz of [-2.2, 1.8]) {
        add(px, 1.95, pz, 0.56, 3.9, 0.56, 0xfef3c7); // Cream marble column
        add(px, 3.72, pz, 0.76, 0.28, 0.76, 0xf59e0b); // Gold-leaf capital
        occupy(px, pz, 0.62, 0.62, 3.9);
      }
    }
    // Curved emerald-felt Baccarat / Blackjack / Roulette gaming tables
    for (const [gx, gz] of [[-2.4, -0.8], [2.4, -0.8], [-2.4, 1.9], [2.4, 1.9]] as const) {
      add(gx, 0.42, gz, 2.35, 0.82, 1.28, 0x451a03); // Mahogany table base
      add(gx, 0.86, gz, 2.22, 0.08, 1.16, 0x047857); // Emerald felt surface
      add(gx, 0.92, gz, 2.42, 0.09, 0.14, 0x78350f); // Padded leather rail
      add(gx - 0.55, 0.94, gz, 0.18, 0.12, 0.18, 0xfacc15); // Chip stacks
      add(gx + 0.55, 0.94, gz, 0.18, 0.12, 0.18, 0xef4444);
      occupy(gx, gz, 2.45, 1.35, 1.0);
    }
  } else if (layout === "universityCampus") {
    // GBA University Tiered Lecture Hall & Campus Classroom (湾区大学阶梯讲堂)
    add(0, 2.15, rear + 0.18, 8.8, 2.15, 0.10, 0x14532d); // Giant university chalkboard
    add(0, 2.25, rear + 0.25, 3.6, 1.75, 0.05, 0xe0f2fe); // Smart lecture projection screen
    add(0, 0.16, rear + 1.35, 7.2, 0.32, 1.65, 0x92400e); // Elevated oak professor stage
    add(-1.8, 0.78, rear + 1.45, 1.55, 1.05, 0.72, 0x78350f); // Multimedia lectern podium
    occupy(-1.8, rear + 1.45, 1.6, 0.78, 1.3);
    // Campus trophy & library cabinet on left wall
    add(-4.9, 1.25, -0.2, 0.58, 2.45, 3.4, 0x713f12);
    occupy(-4.9, -0.2, 0.65, 3.4, 2.45);
    // 3 stepped rows of long university lecture benches & desks
    const rowZs = [-1.15, 0.65, 2.45];
    for (let r = 0; r < rowZs.length; r++) {
      const rz = rowZs[r]!;
      const stepY = r * 0.16;
      for (const side of [-2.2, 2.2]) {
        add(side, stepY + 0.08, rz + 0.2, 3.6, 0.16, 1.45, 0x64748b); // Tiered concrete riser
        add(side, stepY + 0.78, rz - 0.15, 3.45, 0.08, 0.54, 0xd6b072); // Continuous oak lecture desk
        add(side, stepY + 0.46, rz + 0.45, 3.35, 0.10, 0.44, 0x1e3a8a); // Cushioned auditorium bench
        occupy(side, rz, 3.55, 1.25, stepY + 0.85);
      }
    }
  } else if (layoutName === "clinic") {
    // Triage Nurse Station + Pharmacy Window + Medical Imaging Screen + Examination Beds with Privacy Curtains
    for (const x of [-4.25, 4.25]) {
      add(x, 1.36, rear + 2.25, 0.09, 2.72, 3.65, 0xc0d4d0);
      occupy(x, rear + 2.25, 0.12, 3.65, 2.7);
      add(x * 1.32, 0.64, rear + 2.6, 0.89, 0.21, 2.0, 0x86a49e);
      add(x * 1.32, 0.34, rear + 2.6, 0.73, 0.65, 1.72, 0x93a0a0);
      // IV drip stand & vital signs monitor beside bed
      add(x * 1.32 + Math.sign(x) * 0.6, 1.1, rear + 1.8, 0.35, 0.45, 0.25, 0x48cae4);
      occupy(x * 1.32, rear + 2.6, 0.9, 2, 0.77);
    }
    add(0, 0.54, rear + 1.4, 4.7, 1.08, 0.81, 0x729998);
    add(0, 1.12, rear + 1.4, 4.8, 0.09, 0.9, 0xe3e8e2);
    // Red cross & digital queue display above nurse desk
    add(0, 2.35, rear + 0.18, 3.2, 0.68, 0.08, 0x1d3557);
    add(0, 2.35, rear + 0.24, 0.45, 0.45, 0.06, 0xe63946);
    occupy(0, rear + 1.4, 4.8, 0.9, 1.17);
    for (const x of [-4.4, 4.4])
      for (const z of [0.6, 2.8]) {
        add(x, 0.45, z, 2.0, 0.13, 0.57, 0x78928a);
        add(x, 0.68, z - 0.23, 2.0, 0.46, 0.1, 0x78928a);
        add(x, 0.22, z, 1.85, 0.43, 0.27, 0x9aadaa);
        occupy(x, z, 2.0, 0.58, 0.91);
      }
  } else if (layout === "library") {
    counter(4.25, rear + 1.55);
    for (const x of [-4.6, 0])
      for (const z of [rear + 1.8, rear + 4.4]) {
        occupy(x, z, 2.92, 0.76, 1.63);
        add(x, 0.81, z, 2.9, 1.62, 0.1, 0x64554a);
        for (const side of [-1, 1]) add(x + 1.43 * side, 0.81, z, 0.06, 1.62, 0.76, 0x9b8165);
        for (const y of [0.23, 0.62, 1.01, 1.59]) add(x, y, z, 2.9, 0.055, 0.76, 0xaf9477);
        const covers = [0x586f82, 0xb08363, 0x755c76, 0x637b68, 0xc0a577];
        for (const base of [0.38, 0.77, 1.16])
          for (let i = 0; i < 15; i++) {
            const h = 0.17 + 0.026 * (i % 4);
            add(x - 1.27 + i * 0.18, base - 0.12 + h / 2, z + 0.18, 0.15, h, 0.3, covers[(i + Math.round(base * 10)) % covers.length]!);
          }
      }
  } else if (layoutName === "officeLobby") {
    counter(0, rear + 2.25);
    add(0, 1.53, rear + 0.21, 5.8, 3.02, 0.18, 0x56736c);
    occupy(0, rear + 0.21, 5.8, 0.18, 3.04);
    // Elevator bank doors with glowing floor indicators
    for (const ex of [-4.2, 4.2]) {
      add(ex, 1.25, rear + 0.16, 1.5, 2.4, 0.12, 0x8d99ae);
      add(ex, 2.62, rear + 0.18, 0.48, 0.18, 0.08, 0xffbe0b);
    }
    for (const x of [-5.5, 5.5]) {
      add(x, 0.012, 1.2, 3.4, 0.022, 2.75, 0x798b84);
    }
  } else if (layout === "gym") {
    // 24H Bay Area Fitness & Boxing Gym (inspired by designer-home proc-gym-treadmill / proc-dumbbell-rack / proc-mirror-wall)
    // Full-length mirror wall + row of treadmills + bench press stations + dumbbell rack + hydration bar
    add(0, 1.55, rear + 0.12, width * 0.84, 2.5, 0.08, 0xb8d8e8); // Mirror wall
    // 4 Treadmills facing mirror wall
    for (const tx of [-4.2, -1.4, 1.4, 4.2]) {
      add(tx, 0.14, rear + 1.85, 0.88, 0.24, 1.85, 0x222831); // Deck
      add(tx, 0.78, rear + 1.05, 0.84, 1.15, 0.12, 0x393e46); // Upright posts
      add(tx, 1.32, rear + 1.12, 0.72, 0.36, 0.25, 0x00adb5); // LED console
      occupy(tx, rear + 1.85, 0.94, 1.9, 1.38);
    }
    // Dumbbell rack & free-weight benches
    add(-width / 2 + 1.1, 0.62, 1.2, 0.65, 1.18, 3.4, 0x2b2d42);
    for (const y of [0.38, 0.76, 1.12]) {
      add(-width / 2 + 1.1, y, 1.2, 0.58, 0.08, 3.2, 0x8d99ae);
    }
    occupy(-width / 2 + 1.1, 1.2, 0.75, 3.45, 1.25);
    for (const bx of [-1.6, 2.2]) {
      add(bx, 0.28, 1.5, 0.52, 0.48, 1.45, 0xd90429); // Bench pad
      add(bx, 0.68, 0.85, 1.15, 1.1, 0.12, 0x2b2d42);  // Barbell rack
      add(bx, 1.08, 0.85, 1.85, 0.06, 0.06, 0xc0c5ce); // Chrome barbell
      occupy(bx, 1.5, 1.4, 1.55, 1.15);
    }
  } else if (layout === "ktv") {
    // Cyber Livehouse & Neon KTV VIP Box (inspired by designer-home proc-ktv-screen / proc-bar-counter)
    // Giant 4K MV wall screen + stage neon platform + U-shaped plush velvet sofa + crystal cocktail table + bar counter
    add(0, 1.95, rear + 0.18, 6.2, 2.65, 0.12, 0x101828);
    add(0, 1.95, rear + 0.24, 5.8, 2.35, 0.06, 0xff2a85); // Neon MV screen
    add(0, 0.22, rear + 1.25, 6.6, 0.44, 1.6, 0x1d1128);  // Stage deck
    occupy(0, rear + 1.25, 6.6, 1.6, 0.5);
    // U-shaped VIP sofa & illuminated glass table
    add(0, 0.36, 2.1, 4.6, 0.68, 0.95, 0x4a154b);
    add(-2.4, 0.36, 0.9, 0.92, 0.68, 2.6, 0x4a154b);
    add(2.4, 0.36, 0.9, 0.92, 0.68, 2.6, 0x4a154b);
    add(0, 0.38, 0.85, 2.4, 0.52, 1.1, 0x00f0ff); // Glowing cocktail table
    occupy(0, 0.85, 2.45, 1.15, 0.6);
    occupy(0, 2.1, 4.65, 1.0, 0.78);
  } else if (layout === "dojo") {
    // Lingnan Wing Chun & Hung Ga Martial Arts Hall (岭南武馆内堂):
    // Ancestral Master plaque & weapon shrine + 3 Wing Chun wooden dummies + tatami training mat + weapon racks
    add(0, 2.15, rear + 0.16, 5.2, 1.85, 0.12, 0x7c1d1d); // Crimson ancestral plaque wall
    add(0, 0.62, rear + 0.75, 3.8, 1.12, 0.72, 0x4a2c18); // Incense & scroll altar table
    occupy(0, rear + 0.75, 3.9, 0.8, 1.2);
    // Tatami central training floor mat
    add(0, 0.03, 0.65, 6.8, 0.05, 4.8, 0xc8b88a);
    // 3 Indoor Wing Chun Wooden Dummies (室内咏春木人桩)
    for (const dx of [-3.6, 0, 3.6]) {
      add(dx, 0.88, rear + 2.35, 0.32, 1.72, 0.32, 0x8d5b34);
      add(dx, 1.18, rear + 2.62, 0.65, 0.09, 0.45, 0x6b4226);
      occupy(dx, rear + 2.35, 0.7, 0.7, 1.75);
    }
  } else if (layout === "policeStation") {
    // GBA Police Command, Evidence Briefing & Real 3D Iron-Bar Detention Cell (拘留所牢房)
    counter(-1.6, rear + 1.8);
    // Tactical Crime Map & Evidence Board on left-rear wall
    add(-1.6, 2.05, rear + 0.16, 5.2, 1.85, 0.1, 0x102542);
    add(-3.0, 2.05, rear + 0.22, 2.0, 1.35, 0.05, 0xe8e2d5); // Case evidence board
    add(-0.4, 2.05, rear + 0.22, 2.2, 1.35, 0.05, 0x00b4d8); // 11-City GIS live dispatch screen
    // Duty officer desks on left wing
    for (const dz of [0.3, 2.2]) {
      add(-3.2, 0.42, dz, 1.8, 0.76, 0.85, 0x3b4d61);
      add(-3.2, 0.96, dz - 0.15, 0.65, 0.42, 0.08, 0x1d2d44);
      occupy(-3.2, dz, 1.85, 0.9, 0.95);
    }
    // Real 3D Iron-Bar Detention Cell (拘留牢房) in right-rear wing (x: 1.6..5.4, z: rear+0.4..rear+4.0)
    const cellX0 = 1.6;
    const cellX1 = 5.4;
    const cellZFront = rear + 4.0;
    const cellZBack = rear + 0.4;
    // Cell floor concrete slab & header lintel
    add((cellX0 + cellX1) * 0.5, 0.04, (cellZFront + cellZBack) * 0.5, cellX1 - cellX0, 0.08, cellZFront - cellZBack, 0x475569);
    add((cellX0 + cellX1) * 0.5, 2.85, cellZFront, cellX1 - cellX0 + 0.16, 0.28, 0.16, 0x1e293b);
    add(cellX0, 2.85, (cellZFront + cellZBack) * 0.5, 0.16, 0.28, cellZFront - cellZBack, 0x1e293b);
    // Vertical steel prison bars along front & left walls
    for (let bx = cellX0; bx <= cellX1; bx += 0.34) {
      add(bx, 1.45, cellZFront, 0.045, 2.75, 0.045, 0x94a3b8);
    }
    for (let bz = cellZBack + 0.3; bz < cellZFront; bz += 0.34) {
      add(cellX0, 1.45, bz, 0.045, 2.75, 0.045, 0x94a3b8);
    }
    // Cell metal bunk bed + mattress + stainless detention bench
    add(cellX1 - 0.75, 0.48, cellZBack + 1.15, 1.1, 0.18, 2.0, 0x334155);
    add(cellX1 - 0.75, 0.62, cellZBack + 1.15, 1.0, 0.12, 1.9, 0x94a3b8); // lower mattress
    add(cellX1 - 0.75, 1.62, cellZBack + 1.15, 1.1, 0.14, 2.0, 0x334155); // upper bunk
    add(cellX0 + 0.65, 0.42, cellZBack + 0.6, 0.9, 0.48, 0.55, 0x64748b); // detention bench
    occupy(cellX1 - 0.75, cellZBack + 1.15, 1.2, 2.1, 1.8);
  } else if (layoutName === "worldTheater") {
    // Window of the World — Grand 3D Indoor World Performance Theater (世界之窗环球演艺大剧场)
    // Elevated grand stage + golden proscenium arch + glowing Earth backdrop + tiered red velvet seating
    add(0, 0.42, rear + 2.2, 9.6, 0.84, 3.8, 0x1e1b4b); // Main stage platform
    add(0, 2.45, rear + 0.35, 8.2, 3.2, 0.16, 0x0f172a); // Panoramic LED screen
    add(0, 2.5, rear + 0.5, 2.6, 2.4, 0.12, 0x0ea5e9);   // Glowing world-map globe centerpiece
    add(-4.5, 2.3, rear + 3.9, 0.55, 3.8, 0.55, 0xd97706); // Left golden proscenium pillar
    add(4.5, 2.3, rear + 3.9, 0.55, 3.8, 0.55, 0xd97706);  // Right golden proscenium pillar
    add(0, 4.0, rear + 3.9, 9.6, 0.48, 0.65, 0xf59e0b);    // Golden top arch lintel
    occupy(0, rear + 2.2, 9.6, 3.8, 1.2);
    // 3 tiered rows of crimson velvet theater seating
    for (let row = 0; row < 3; row++) {
      const rz = 0.6 + row * 1.45;
      const ry = 0.36 + row * 0.14;
      add(0, ry * 0.5, rz, 8.8, ry, 0.85, 0x312e81);
      add(0, ry + 0.32, rz + 0.25, 8.4, 0.65, 0.18, 0x991b1b); // Red velvet backrest
      occupy(0, rz, 8.8, 0.9, ry + 0.7);
    }
  } else if (layout === "courthouse") {
    // High Court Trial Chamber (inspired by designer-home proc-judge-bench / proc-witness-stand)
    // Elevated judge dais + national emblem backdrop + prosecution & defense desks + public gallery benches
    add(0, 0.25, rear + 1.65, 6.8, 0.48, 2.4, 0x5c3a21);
    add(0, 0.92, rear + 1.85, 4.6, 1.15, 0.88, 0x7c4728); // Judge bench
    add(0, 2.45, rear + 0.16, 2.2, 2.2, 0.12, 0xb81d13);  // Emblem wall
    occupy(0, rear + 1.65, 6.8, 2.4, 1.35);
    // Prosecution & Defense counsel tables
    for (const side of [-2.8, 2.8]) {
      add(side, 0.42, 0.15, 2.2, 0.78, 0.85, 0x6b4423);
      occupy(side, 0.15, 2.25, 0.9, 0.85);
    }
    // Public gallery pews
    for (const gz of [1.85, 3.1]) {
      add(0, 0.36, gz, 6.4, 0.68, 0.65, 0x7f5539);
      occupy(0, gz, 6.4, 0.7, 0.75);
    }
  } else if (layout === "teahouse") {
    // Lingnan Curio & Tatami Tea Salon (inspired by designer-home proc-bogujia / proc-tatami / proc-han-an)
    // Curio display shelf (博古架) + celadon vases + elevated tatami tea platforms + low carved rosewood tea tables
    add(0, 1.35, rear + 0.42, 5.8, 2.45, 0.48, 0x4a2c18); // Bogujia curio shelf
    occupy(0, rear + 0.42, 5.85, 0.55, 2.5);
    // Keep the center aisle open between the entrance and the tea seating.
    for (const tx of [-3.2, 3.2]) {
      for (const tz of [-0.2, 2.2]) {
        add(tx, 0.08, tz, 2.2, 0.14, 1.8, 0xc8b88a); // Tatami mat
        add(tx, 0.32, tz, 1.15, 0.34, 0.72, 0x5c2c16); // Low rosewood tea table
        add(tx, 0.54, tz, 0.28, 0.16, 0.28, 0x72b095); // Celadon tea set
        occupy(tx, tz, 1.25, 0.8, 0.55);
      }
    }
  } else if (layout === "apartment") {
    // Dynamic Multi-Zone Residential Suite (inspired by designer-home FLOORPLAN_LAYOUTS + clearance rules)
    // Automatically scales to building width/depth: Living Lounge (SW), Open Kitchen & Bar (NE), Master Bedroom (NW), Bath (SE)
    const wallH = 2.65;
    // Internal partition wall with doorway between Living and Master Bedroom
    add(-width * 0.22, wallH / 2, -0.6, width * 0.42, wallH, 0.14, 0xe8e2d5);
    occupy(-width * 0.22, -0.6, width * 0.42, 0.18, wallH);
    // Master Bed & Nightstands (NW zone)
    add(-width * 0.26, 0.32, rear + 1.55, 2.1, 0.56, 1.85, 0xd8d2e8);
    add(-width * 0.26, 0.78, rear + 0.7, 2.1, 0.65, 0.16, 0x5e503f);
    occupy(-width * 0.26, rear + 1.55, 2.15, 1.9, 0.95);
    // Open Kitchen Cabinets & Island Counter (NE zone)
    add(width * 0.25, 0.46, rear + 0.55, width * 0.38, 0.9, 0.68, 0x2f4f46);
    add(width * 0.25, 0.93, rear + 0.55, width * 0.39, 0.06, 0.72, 0xf2ece1);
    occupy(width * 0.25, rear + 0.55, width * 0.39, 0.75, 0.98);
    // Living Room Rug, L-Sofa & Smart TV Console (SW zone)
    add(-width * 0.22, 0.02, 1.65, 3.8, 0.03, 2.6, 0x355c7d);
    add(-width * 0.22, 0.38, 2.35, 2.6, 0.68, 0.92, 0xc46a4a);
    add(-width * 0.22, 0.45, 0.25, 1.8, 0.52, 0.45, 0x3d352e);
    add(-width * 0.22, 1.15, 0.22, 1.55, 0.88, 0.07, 0x11161d);
    occupy(-width * 0.22, 2.35, 2.65, 0.96, 0.78);
    occupy(-width * 0.22, 0.25, 1.85, 0.5, 1.45);
    // Dining Nook (SE zone)
    add(width * 0.24, 0.4, 1.45, 1.45, 0.76, 0.95, 0x8d6844);
    occupy(width * 0.24, 1.45, 1.5, 1.0, 0.8);
  } else if (layoutName === "szNorthHsr") {
    // 🚄 深圳北站宏伟高铁枢纽出发大厅（钢桁架拱顶 + 巨幅LED时刻表 + 8组检票闸机 + 候车座椅阵 + 复兴号站台景观）
    const halfW = width * 0.5;
    // 5 Monumental vaulted steel-truss roof arches + blue glass skylight strips
    for (let i = 0; i < 5; i++) {
      const az = rear + 2.4 + i * ((depth - 4.8) / 4);
      add(0, 8.6, az, width - 0.6, 0.42, 0.48, 0xe2e8f0);
      add(-halfW + 0.55, 4.4, az, 0.65, 8.6, 0.65, 0xcbd5e1);
      add(halfW - 0.55, 4.4, az, 0.65, 8.6, 0.65, 0xcbd5e1);
      add(0, 8.85, az + 1.4, width - 4.0, 0.14, 1.2, 0x38bdf8);
    }
    // Giant High-Speed Rail Departure LED Board on rear concourse wall
    add(0, 5.4, rear + 0.28, Math.min(14.0, width * 0.55), 2.6, 0.18, 0x0f172a);
    add(0, 5.4, rear + 0.40, Math.min(13.2, width * 0.52), 0.22, 0.06, 0x38bdf8);
    add(0, 4.6, rear + 0.40, Math.min(12.4, width * 0.48), 0.18, 0.06, 0xfacc15);
    // Mezzanine commercial balcony gallery along both sides
    for (const sx of [-halfW + 2.2, halfW - 2.2]) {
      add(sx, 4.2, 0, 3.6, 0.28, depth - 3.0, 0xdbeafe);
      add(sx + (sx < 0 ? 1.75 : -1.75), 4.85, 0, 0.08, 1.1, depth - 3.0, 0x38bdf8);
    }
    // 8 Automatic HSR Ticket Turnstile Gates (A1-A8 检票口)
    for (let i = 0; i < 8; i++) {
      const gx = -8.4 + i * 2.4;
      add(gx, 0.58, rear + 3.2, 0.36, 1.15, 1.35, 0x1e3a8a);
      add(gx, 1.22, rear + 3.2, 0.4, 0.14, 0.4, 0x22c55e);
      occupy(gx, rear + 3.2, 0.45, 1.4, 1.25);
    }
    // Central waiting bench islands
    for (const bx of [-5.2, 5.2]) {
      for (const bz of [-1.2, 2.2, 5.4]) {
        add(bx, 0.34, bz, 4.2, 0.46, 0.95, 0x64748b);
        add(bx, 0.68, bz - 0.32, 4.2, 0.48, 0.14, 0x475569);
        occupy(bx, bz, 4.3, 1.05, 0.95);
      }
    }
    // Central HSR Customer Service Island + Fuxinghao model display
    add(0, 0.52, 1.8, 3.4, 1.04, 2.2, 0x1e40af);
    add(0, 1.10, 1.8, 3.55, 0.12, 2.35, 0xf8fafc);
    occupy(0, 1.8, 3.6, 2.4, 1.18);
  } else if (layoutName === "baoanAirportT3") {
    // ✈️ 深圳宝安国际机场 T3「大飞鱼」航站楼（标志性六边形蜂窝穹顶 + 树形空调柱 + A/B/C 值机岛 + 免税岛 + 航班大屏）
    const halfW = width * 0.5;
    // Iconic White Honeycomb Double-Skin Skylight Ceiling Grid (大飞鱼蜂窝穹顶)
    for (let ix = -3; ix <= 3; ix++) {
      for (let iz = -2; iz <= 2; iz++) {
        add(ix * 3.8, 9.2, iz * 3.8, 3.2, 0.24, 0.38, 0xf8fafc);
        add(ix * 3.8, 9.2, iz * 3.8, 0.38, 0.24, 3.2, 0xf8fafc);
        add(ix * 3.8 + 1.8, 9.35, iz * 3.8 + 1.8, 1.5, 0.12, 1.5, 0x7dd3fc);
      }
    }
    // Sculptural White Tree-Like Air-Conditioning Cones (T3 标志性白色树形空调柱)
    for (const [tx, tz] of [[-9.5, -4.5], [9.5, -4.5], [-9.5, 4.5], [9.5, 4.5]] as const) {
      add(tx, 2.4, tz, 1.15, 4.8, 1.15, 0xf1f5f9);
      add(tx, 5.2, tz, 2.35, 1.4, 2.35, 0xe2e8f0);
      add(tx, 6.1, tz, 2.8, 0.28, 2.8, 0x38bdf8);
      occupy(tx, tz, 1.35, 1.35, 5.0);
    }
    // Giant International Flight Information Board
    add(0, 5.8, rear + 0.3, Math.min(15.0, width * 0.54), 2.5, 0.2, 0x0f172a);
    add(0, 6.2, rear + 0.42, Math.min(14.0, width * 0.50), 0.22, 0.06, 0x22d3ee);
    add(0, 5.3, rear + 0.42, Math.min(13.0, width * 0.46), 0.18, 0.06, 0xfacc15);
    // 3 Check-in Islands (A / B / C 值机岛 + 行李传送带)
    for (const ix of [-7.2, 0, 7.2]) {
      add(ix, 0.52, -2.5, 3.8, 1.04, 1.6, 0xf8fafc);
      add(ix, 1.08, -2.5, 3.95, 0.1, 1.75, 0x0284c7);
      add(ix, 0.28, -4.1, 3.4, 0.52, 0.85, 0x334155);
      add(ix, 2.9, -2.5, 2.8, 0.45, 0.22, 0x0ea5e9);
      occupy(ix, -2.5, 4.0, 2.4, 1.2);
    }
    // Luxury Duty-Free Boutique & Boarding Lounge Seating
    for (const dx of [-5.8, 5.8]) {
      add(dx, 0.56, 4.6, 4.4, 1.12, 1.4, 0x1e293b);
      add(dx, 1.25, 4.6, 4.2, 0.22, 1.2, 0xf59e0b);
      occupy(dx, 4.6, 4.5, 1.5, 1.3);
    }
    // Security Screening Archways leading to Gates
    for (const sx of [-3.2, 0, 3.2]) {
      add(sx - 0.7, 1.3, rear + 2.4, 0.18, 2.6, 0.55, 0x94a3b8);
      add(sx + 0.7, 1.3, rear + 2.4, 0.18, 2.6, 0.55, 0x94a3b8);
      add(sx, 2.55, rear + 2.4, 1.6, 0.22, 0.55, 0x0ea5e9);
    }
    add(-halfW + 0.2, 4.5, 0, 0.25, 9.0, depth - 2.0, 0xe0f2fe);
  } else if (layout === "busTerminal") {
    // 🚌 湾区客运汽车总站（售票窗 + 4个发车检票口 + 候车区 + 班车时刻屏）
    add(0, 3.6, rear + 0.25, Math.min(10.0, width * 0.6), 1.6, 0.15, 0x0f172a);
    add(0, 3.6, rear + 0.34, Math.min(9.2, width * 0.55), 0.18, 0.05, 0xfacc15);
    counter(-4.2, rear + 2.2);
    counter(4.2, rear + 2.2);
    for (let i = 0; i < 4; i++) {
      const gx = -5.4 + i * 3.6;
      add(gx, 1.25, 3.6, 0.25, 2.5, 0.25, 0x0284c7);
      add(gx + 1.2, 2.45, 3.6, 2.4, 0.35, 0.2, 0x0ea5e9);
    }
    for (const bz of [-0.5, 1.6]) {
      add(0, 0.35, bz, 6.8, 0.45, 0.85, 0x475569);
      occupy(0, bz, 6.9, 0.95, 0.8);
    }
  } else if (layoutName === "metroHubHall") {
    // 🚇 深圳地铁大型换乘站厅（1/4/11号线发光导向梁 + 客服中心 + 自动售票机 + 8组进站闸机）
    add(-width * 0.28, 4.6, 0, 0.45, 0.45, depth - 2.0, 0x16a34a);
    add(0, 4.6, 0, 0.45, 0.45, depth - 2.0, 0xdc2626);
    add(width * 0.28, 4.6, 0, 0.45, 0.45, depth - 2.0, 0x7c3aed);
    // Central glass customer service kiosk
    add(0, 0.55, 1.2, 3.2, 1.1, 2.4, 0x0f766e);
    add(0, 1.75, 1.2, 3.1, 1.2, 2.3, 0x99f6e4);
    occupy(0, 1.2, 3.3, 2.5, 2.4);
    // 6 Ticket Vending Machines along west wall
    for (let i = 0; i < 6; i++) {
      const mz = -4.5 + i * 1.8;
      add(-width * 0.44, 1.05, mz, 0.65, 2.1, 0.95, 0x0284c7);
      occupy(-width * 0.44, mz, 0.75, 1.0, 2.1);
    }
    // 8 Metro Fare Gates
    for (let i = 0; i < 8; i++) {
      const gx = -7.0 + i * 2.0;
      add(gx, 0.52, rear + 3.0, 0.32, 1.04, 1.25, 0x334155);
      add(gx, 1.08, rear + 3.0, 0.34, 0.1, 0.35, 0x22c55e);
      occupy(gx, rear + 3.0, 0.4, 1.3, 1.15);
    }
  } else {
    for (const x of [-width * 0.35, width * 0.35]) {
      for (const z of [rear + 2.6, rear + 6.5, rear + 10.4]) {
        add(x, 0.53, z, 3.45, 1.06, 1.22, 0x9b7860);
        add(x, 1.11, z, 3.52, 0.09, 1.32, 0xd0c8b7);
        add(x, 1.4, z, 2.7, 0.48, 0.95, 0x9daa9e);
        occupy(x, z, 3.52, 1.32, 1.6);
      }
    }
    for (const z of [-1.7, 2.45]) {
      add(0, 0.43, z, 2.45, 0.85, 0.71, 0x82a098);
      add(0, 0.91, z, 2.51, 0.12, 0.74, 0xc4b59c);
      occupy(0, z, 2.51, 0.74, 0.98);
    }
  }
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.65 }), parts.length);
  mesh.name = {
    cafe: "咖啡馆吧台与卡座",
    market: "超市收银区与货架",
    classroom: "教室课桌与讲台",
    clinic: "医院候诊与登记",
    mall: "宝安壹方城（B2-L5 七层 · 地铁直连）",
    daqianli: "宝安大仟里（B1-L5 六层 · 坪洲地铁直连）",
    library: "图书馆服务台与书架",
    officeLobby: "办公楼接待大堂",
    restaurant: "广式茶楼与烧腊明档",
    hotel: "五星酒店大堂与礼宾台",
    cinema: "巨幕影院与阶梯观影席",
    gym: "24H 铁馆健身房与力量区",
    ktv: "霓虹 Livehouse 与 KTV 包厢",
    dojo: "岭南武馆木人桩与演武堂",
    policeStation: "警务指挥大厅与刑侦情报板",
    courthouse: "湾区高等法院审判庭",
    teahouse: "岭南非遗茶室与博古架雅座",
    apartment: "精装样板住宅（客餐厨卧全屋）",
    barLounge: "精酿清吧与酒廊吧台",
    techOffice: "科技公司开放办公与会议区",
    villaResort: "度假泳池别墅会客厅",
    villaGlass: "通透玻璃幕墙别墅大厅",
    styleNordic: "北欧轻奢样板间",
    styleLuxury: "轻奢现代样板间",
    styleIndustrial: "工业复古 Loft 样板间",
    styleJapanese: "日式侘寂原木样板间",
    styleChinese: "新中式雅韵大宅样板间",
    convenienceStore: "24H 便利店（7-Eleven / 美宜佳）",
    borderPort: "深港跨境口岸联检大厅",
    nightMarketDiner: "城中村大排档 · 潮汕牛肉火锅",
    barberFashion: "潮牌买手店 & 造型理发沙龙",
    carShowroom: "湾区新能源 4S 店 & 超跑展厅",
    esportsLounge: "赛博电竞网吧 & 桌球棋牌室",
    worldTheater: "世界之窗 · 环球演艺室内大剧场",
    concertArena: "湾区大运中心 · 室内演唱会体育馆",
    villageRental: "城中村出租屋（握手楼单间）",
    recycleStation: "社区废品回收站（称重打包）",
    secondhandWarehouse: "二手家具家电回收翻新仓库",
    daipaidongKitchen: "大排档猛火后厨（四眼灶）",
    milkTeaShop: "手打柠檬茶 / 奶茶店",
    barberShop: "城中村理发店（Tony 造型）",
    erClinic: "三甲医院急诊室",
    airportGates: "多口候机厅（G1–G6）",
    airportApron: "停机坪（多架客机 + 摆渡接驳车）",
    bankHall: "湾区银行网点 & 政务服务中心",
    undergroundParking: "地下超充停车场 & 车库",
    szNorthHsr: "深圳北站 · 宏伟高铁出发大厅",
    baoanAirportT3: "深圳宝安国际机场 · T3 大飞鱼航站楼",
    busTerminal: "湾区长途客运汽车总站大厅",
    metroHubHall: "深圳地铁 · 超级枢纽换乘站厅",
    hkChaChaanTeng: "香港复古冰室 · 丝袜奶茶与卡座茶餐厅",
    gzDimSumHall: "广州西关早茶楼 · 满洲窗点心大厅",
    macauCasinoHall: "澳门金碧辉煌娱乐场大厅",
    universityCampus: "湾区大学阶梯讲堂 & 校园教学楼",
    fireStation: "119 湾区消防特勤站车库与接警室",
  }[layout];
  mesh.receiveShadow = true;
  const transform = new THREE.Object3D();
  const color = new THREE.Color();
  parts.forEach((part, i) => {
    transform.position.set(...part.position);
    transform.scale.set(...part.scale);
    transform.updateMatrix();
    mesh.setMatrixAt(i, transform.matrix);
    mesh.setColorAt(i, color.setHex(part.color));
  });
  mesh.computeBoundingSphere();
  return { mesh, obstacles };
}
