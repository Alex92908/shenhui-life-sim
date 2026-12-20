import * as THREE from "three";

export interface TransitLineStyle {
  badge: string;
  color: string;
  accent: string;
  isHsr: boolean;
}

const SZ_LINE_COLORS: Record<string, string> = {
  "1": "#00AB39", "1号线": "#00AB39",
  "2": "#E07A00", "2号线": "#E07A00",
  "3": "#00A2E1", "3号线": "#00A2E1",
  "4": "#D91E2A", "4号线": "#D91E2A",
  "5": "#9B51E0", "5号线": "#9B51E0",
  "6": "#00C3A7", "6号线": "#00C3A7", "6B": "#00C3A7",
  "7": "#0033A0", "7号线": "#0033A0",
  "8": "#E07A00", "8号线": "#E07A00",
  "9": "#8B5E3C", "9号线": "#8B5E3C",
  "10": "#F06292", "10号线": "#F06292",
  "11": "#6E2549", "11号线": "#6E2549",
  "12": "#A78BFA", "12号线": "#A78BFA",
  "13": "#D48806", "13号线": "#D48806",
  "14": "#F2C94C", "14号线": "#F2C94C",
  "16": "#1E40AF", "16号线": "#1E40AF",
  "20": "#38BDF8", "20号线": "#38BDF8",
};

const GZ_LINE_COLORS: Record<string, string> = {
  "1": "#F3D03E", "2": "#00629B", "3": "#ECA154", "4": "#00843D",
  "5": "#C5003E", "6": "#80225F", "7": "#97D700", "8": "#008C95",
  "9": "#71CC98", "10": "#7D9BC1", "11": "#FFB81C", "12": "#59621D",
  "13": "#8E8C13", "14": "#81312F", "18": "#0047BA", "21": "#201747",
  "22": "#CD5228", "APM": "#00B5E2", "广佛": "#C4D600",
};

const HK_LINE_COLORS: Record<string, string> = {
  "荃灣": "#E2231A", "荃湾": "#E2231A",
  "港島": "#007DC5", "港岛": "#007DC5",
  "觀塘": "#00AB4E", "观塘": "#00AB4E",
  "將軍澳": "#7D499D", "将军澳": "#7D499D",
  "東涌": "#F7943E", "东涌": "#F7943E",
  "機場快": "#00888A", "机场快": "#00888A",
  "東鐵": "#53B7E8", "东铁": "#53B7E8",
  "屯馬": "#9A3B26", "屯马": "#9A3B26",
  "南港島": "#CBD300", "南港岛": "#CBD300",
  "迪士尼": "#F173AC",
  "輕鐵": "#D3A809", "轻铁": "#D3A809",
};

/** Resolve official 11-city GBA rail line badge, livery color, and HSR/intercity flag. */
export function getRailLineStyle(regionId: string, rawLine: string): TransitLineStyle {
  const line = (rawLine || "").trim();
  const isHsr = /高铁|高鐵|城际|城際|广深港|广珠|广肇|广惠|莞惠|佛莞|赣深|厦深|CR400|G\d|C\d|D\d/i.test(line)
    || regionId === "zh" || regionId === "zs" || regionId === "jm" || regionId === "zq";

  if (isHsr) {
    const shortBadge = line.length > 10 ? line.replace(/广州东环-|广佛南环-/, "").slice(0, 10) : (line || "广深港高铁");
    return { badge: shortBadge, color: "#C8102E", accent: "#F59E0B", isHsr: true };
  }

  if (regionId === "hk") {
    for (const [k, color] of Object.entries(HK_LINE_COLORS)) {
      if (line.includes(k)) return { badge: line, color, accent: "#F8FAFC", isHsr: false };
    }
    return { badge: line || "港鐵", color: "#007DC5", accent: "#F8FAFC", isHsr: false };
  }

  if (regionId === "gz" || line.includes("广州地铁")) {
    const m = line.match(/(APM|广佛|\d+)/i);
    const key = m ? m[1]!.toUpperCase() : "";
    const color = GZ_LINE_COLORS[key] ?? "#00629B";
    const badge = key ? (key === "APM" || key === "广佛" ? `${key}线` : `${key}号线`) : (line || "广州地铁");
    return { badge, color, accent: "#FDE047", isHsr: false };
  }

  if (regionId === "fs") {
    const m = line.match(/(\d+)/);
    const color = m?.[1] === "2" ? "#D91E2A" : m?.[1] === "3" ? "#0072CE" : "#C4D600";
    return { badge: m ? `佛山${m[1]}号线` : (line || "广佛线"), color, accent: "#FFFFFF", isHsr: false };
  }

  if (regionId === "dg") {
    return { badge: line || "东莞2号线", color: "#D91E2A", accent: "#FFFFFF", isHsr: false };
  }

  if (regionId === "mo") {
    return { badge: line || "澳門輕軌", color: "#009E60", accent: "#FACC15", isHsr: false };
  }

  if (regionId === "hz") {
    return { badge: line || "莞惠城际", color: "#0284C7", accent: "#F59E0B", isHsr: true };
  }

  // Default: Shenzhen Metro official palette
  const cleanNum = line.replace(/^深圳地铁/, "").replace(/号线$/, "").trim();
  const szColor = SZ_LINE_COLORS[cleanNum] ?? SZ_LINE_COLORS[line] ?? "#00AB39";
  const badge = /^\d+[A-Z]?$/i.test(cleanNum) ? `${cleanNum}号线` : (line || "1号线");
  return { badge, color: szColor, accent: "#F8FAFC", isHsr: false };
}

/** Shared cache of glowing LED display CanvasTextures (keyed by route text + color). */
const _ledTexCache = new Map<string, THREE.CanvasTexture>();

export function getTransitLedTexture(
  code: string,
  destination: string,
  badgeHex = "#f59e0b",
  ledTextHex = "#fde047",
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const cleanCode = (code || "公交").slice(0, 8);
  const cleanDest = (destination || "").replace(/(?:公交站|巴士站|总站|總站)$/u, "").slice(0, 12);
  const key = `${cleanCode}|${cleanDest}|${badgeHex}|${ledTextHex}`;
  const cached = _ledTexCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Deep matte black LED housing
  ctx.fillStyle = "#080b10";
  ctx.fillRect(0, 0, 512, 96);

  // Subtle dot-matrix LED grid
  ctx.fillStyle = "rgba(255,255,255,0.03)";
  for (let y = 4; y < 96; y += 8) ctx.fillRect(0, y, 512, 2);

  // Route number pill on left
  ctx.fillStyle = badgeHex;
  ctx.beginPath();
  ctx.roundRect(10, 12, 168, 72, 12);
  ctx.fill();

  ctx.fillStyle = "#080b10";
  ctx.font = "900 44px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(cleanCode, 94, 50, 156);

  // Glowing destination text on right
  ctx.fillStyle = ledTextHex;
  ctx.font = "800 36px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(cleanDest ? `→ ${cleanDest}` : "湾区公交", 194, 50, 306);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (_ledTexCache.size > 160) {
    const oldest = _ledTexCache.keys().next().value;
    if (oldest) {
      _ledTexCache.get(oldest)?.dispose();
      _ledTexCache.delete(oldest);
    }
  }
  _ledTexCache.set(key, tex);
  return tex;
}

/**
 * Attach crisp glowing 3D LED route display boards (front windshield header,
 * right boarding side, and rear header) to a city bus model.
 */
export function attachBusLedDisplays(
  busRoot: THREE.Object3D,
  routeRef: string,
  terminus: string,
  badgeHex = "#f59e0b",
): void {
  const existing = busRoot.getObjectByName("world2-bus-led-boards");
  if (existing) busRoot.remove(existing);

  const tex = getTransitLedTexture(routeRef, terminus, badgeHex, "#fde047");
  if (!tex) return;

  const group = new THREE.Group();
  group.name = "world2-bus-led-boards";

  const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });

  // Measure bus bounds in local space so boards sit flush on front, right side, and rear
  busRoot.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(busRoot);
  if (box.isEmpty()) return;
  const invRoot = busRoot.matrixWorld.clone().invert();
  box.applyMatrix4(invRoot);

  const width = Math.max(2.2, box.max.x - box.min.x);
  const height = Math.max(2.6, box.max.y - box.min.y);
  const headerY = box.min.y + height * 0.87;

  // Front LED header (+Z)
  const frontBoard = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(1.85, width * 0.72), 0.34), mat);
  frontBoard.position.set(0, headerY, box.max.z + 0.03);
  group.add(frontBoard);

  // Rear LED header (-Z)
  const rearBoard = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(1.45, width * 0.56), 0.28), mat);
  rearBoard.position.set(0, headerY, box.min.z - 0.03);
  rearBoard.rotation.y = Math.PI;
  group.add(rearBoard);

  // Right-side boarding LED strip (-X or +X depending on model orientation; place on both sides for visibility!)
  for (const side of [-1, 1]) {
    const sideBoard = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 0.28), mat);
    sideBoard.position.set(side * (width * 0.5 + 0.025), box.min.y + height * 0.74, box.max.z * 0.32);
    sideBoard.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    group.add(sideBoard);
  }

  busRoot.add(group);
}
