/**
 * 8-in-1 Greater Bay Area Public Transit Smart Orchestrator.
 * Plans realistic multi-modal public transit options (City Bus / Night N-Bus,
 * Metro, Intercity Coach, Intercity Rail, Conventional Train K/Z/T, High-Speed Rail G/D,
 * Cross-Bay Ferry, and Aviation / eVTOL Air Taxi) with authentic operating hours,
 * night-closure notices, real fares, and ETA estimates.
 */

export type TransitModeId =
  | "taxi"
  | "bus"
  | "metro"
  | "coach"
  | "intercity_rail"
  | "train"
  | "hsr"
  | "ferry"
  | "flight";

export interface TransitOption {
  mode: TransitModeId;
  icon: string;
  label: string;
  lineBadge: string;
  operatingHours: string;
  operating: boolean;
  closedReason?: string;
  fareYuan: number;
  etaMin: number;
  summary: string;
  recommended?: boolean;
  /** Optional 3D ride execution hint */
  rideKind: "metro_3d" | "bus_3d" | "teleport_transit";
}

export interface TransitPlanInput {
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
  destName: string;
  regionName: string;
  hourOfDay: number; // 0..24
  nearestFromStation?: string | null;
  nearestToStation?: string | null;
  metroStationsCount?: number;
  metroFare?: number;
  metroSummary?: string;
}

function inWindow(hour: number, start: number, end: number): boolean {
  const h = ((hour % 24) + 24) % 24;
  return h >= start && h < end;
}

export function formatGameClock(hourOfDay: number): string {
  const h = ((hourOfDay % 24) + 24) % 24;
  const hh = String(Math.floor(h)).padStart(2, "0");
  const mm = String(Math.floor((h % 1) * 60)).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function planGbaPublicTransit(input: TransitPlanInput): TransitOption[] {
  const distM = Math.hypot(input.toX - input.fromX, input.toZ - input.fromZ);
  const distKm = Math.max(0.3, distM / 1000);
  const h = ((input.hourOfDay % 24) + 24) % 24;
  const clockStr = formatGameClock(h);
  // Real-world GBA geography: Shenzhen / Guangzhou span 35-50km intra-city.
  // Never suggest intercity rail / HSR / K/Z express trains for intra-city trips (< 32 km)!
  const isCrossCity = distKm >= 32;
  const isLongHaulRail = distKm >= 45;
  const isNight = h >= 23.0 || h < 6.0;

  const options: TransitOption[] = [];

  // 0. Ride-Hailing / Taxi (24h door-to-door — real #1 choice at midnight when metro is closed!)
  const taxiRate = isNight ? 3.2 : 2.6;
  const taxiFare = Math.max(13, Math.round(13 + Math.max(0, distKm - 2) * taxiRate));
  const taxiEta = Math.max(4, Math.round((distKm / (isNight ? 46 : 32)) * 60 + 3));
  const metroOpen = inWindow(h, 6.0, 23.5);
  options.push({
    mode: "taxi",
    icon: "🚕",
    label: isCrossCity ? "跨城专车 / 网约车" : "网约车 / 出租车",
    lineBadge: isNight ? "24H 夜间快车" : "湾区快车 / 纯电的士",
    operatingHours: "24 小时全天候",
    operating: true,
    fareYuan: taxiFare,
    etaMin: taxiEta,
    summary: isNight
      ? `深夜点对点直达「${input.destName}」· 约 ${distKm.toFixed(1)} 公里 · 3 分钟内接单`
      : `门到门直达「${input.destName}」· 约 ${distKm.toFixed(1)} 公里 · 免换乘`,
    recommended: !metroOpen || (!isCrossCity && distKm < 3),
    rideKind: "teleport_transit",
  });

  // 1. City Bus (Daytime 06:00-22:30, Night N-Bus 22:30-06:00 -> always available!)
  const isDayBus = inWindow(h, 6.0, 22.5);
  const busLine = isDayBus
    ? `M${109 + (Math.round(Math.abs(input.toX + input.toZ)) % 420)}路`
    : `N${8 + (Math.round(Math.abs(input.toX)) % 24)}路夜班`;
  const busFare = isDayBus ? (distKm > 10 ? 3 : 2) : 4;
  const busEta = Math.max(4, Math.round((distKm / 18) * 60 + 4));
  if (!isCrossCity) {
    options.push({
      mode: "bus",
      icon: "🚌",
      label: isDayBus ? "城市公交" : "夜班公交专线",
      lineBadge: busLine,
      operatingHours: isDayBus ? "06:00–22:30" : "22:30–06:00 通宵",
      operating: true,
      fareYuan: busFare,
      etaMin: busEta,
      summary: isDayBus
        ? `直达${input.destName}附近公交站 · 约 ${distKm.toFixed(1)} 公里`
        : `夜间兜底专线直达${input.destName}附近 · 当前 ${clockStr} 正常发车`,
      recommended: false,
      rideKind: "bus_3d",
    });
  }

  // 2. City Metro (06:00-23:30 — intra-city backbone)
  const metroFare = input.metroFare ?? Math.min(9, Math.max(3, Math.round(2 + distKm * 0.32)));
  const metroEta = Math.max(5, Math.round((distKm / 36) * 60 + 5));
  const hasRealStations = Boolean(input.nearestFromStation && input.nearestToStation && input.nearestFromStation !== input.nearestToStation);
  if (!isCrossCity || distKm < 42) {
    options.push({
      mode: "metro",
      icon: "🚇",
      label: "城市地铁",
      lineBadge: hasRealStations ? `${input.nearestFromStation} → ${input.nearestToStation}` : `${input.regionName}轨道交通`,
      operatingHours: "06:00–23:30",
      operating: metroOpen,
      closedReason: metroOpen ? undefined : `当前 ${clockStr} 地铁已停止营运（06:00 恢复首班车）`,
      fareYuan: metroFare,
      etaMin: metroEta,
      summary: input.metroSummary
        ? `${input.metroSummary} · 出站步行即达「${input.destName}」`
        : hasRealStations
          ? `最近进站 ${input.nearestFromStation}，抵达 ${input.nearestToStation}`
          : `就近轨道站乘车前往「${input.destName}」`,
      recommended: metroOpen && !isCrossCity && distKm >= 3,
      rideKind: "metro_3d",
    });
  }

  // 3. Intercity Coach / Cross-Bay Shuttle Bus (Cross-city only >= 32 km)
  if (isCrossCity) {
    const coachOpen = inWindow(h, 6.0, 23.0);
    const coachLine = "深中/粤港跨市专线大巴";
    const coachFare = Math.min(68, Math.max(18, Math.round(12 + distKm * 0.65)));
    const coachEta = Math.max(25, Math.round((distKm / 62) * 60 + 10));
    options.push({
      mode: "coach",
      icon: "🚐",
      label: "跨市大巴",
      lineBadge: coachLine,
      operatingHours: "06:00–23:00",
      operating: coachOpen,
      closedReason: coachOpen ? undefined : `当前 ${clockStr} 跨市大巴末班已发（06:00 恢复）`,
      fareYuan: coachFare,
      etaMin: coachEta,
      summary: `高速直达跨城客运站 · 约 ${distKm.toFixed(1)} 公里 · 一人一座`,
      rideKind: "teleport_transit",
    });

    // 4. Intercity Rail (06:30-23:00 — Cross-city only)
    const icRailOpen = inWindow(h, 6.5, 23.0);
    const icFare = Math.min(65, Math.max(22, Math.round(14 + distKm * 0.55)));
    const icEta = Math.max(15, Math.round((distKm / 120) * 60 + 8));
    options.push({
      mode: "intercity_rail",
      icon: "🚈",
      label: "城际轨道",
      lineBadge: "广深/广惠/广珠城际",
      operatingHours: "06:30–23:00",
      operating: icRailOpen,
      closedReason: icRailOpen ? undefined : `当前 ${clockStr} 城际轨道已停运（06:30 首班）`,
      fareYuan: icFare,
      etaMin: icEta,
      summary: `公交化扫码进站 · 160 km/h 跨城城际动车组`,
      recommended: icRailOpen && distKm <= 55,
      rideKind: "teleport_transit",
    });

    // 5. High-Speed Rail (06:30-23:15 — Cross-city only)
    const hsrOpen = inWindow(h, 6.5, 23.25);
    const hsrFare = Math.min(118, Math.max(38, Math.round(28 + distKm * 0.85)));
    const hsrEta = Math.max(12, Math.round((distKm / 260) * 60 + 8));
    options.push({
      mode: "hsr",
      icon: "🚄",
      label: "高铁动车",
      lineBadge: "G6528 复兴号",
      operatingHours: "06:30–23:15",
      operating: hsrOpen,
      closedReason: hsrOpen ? undefined : `当前 ${clockStr} 高铁夜间天窗检修中（06:30 恢复）`,
      fareYuan: hsrFare,
      etaMin: hsrEta,
      summary: "广深港 / 赣深 / 深湛高铁 · 300 km/h 跨城极速直达",
      recommended: hsrOpen && distKm > 55,
      rideKind: "teleport_transit",
    });

    // 6. Cross-Bay Ferry (07:30-21:00 — Cross-city only)
    const ferryOpen = inWindow(h, 7.5, 21.0);
    const ferryFare = Math.min(130, Math.max(55, Math.round(45 + distKm * 0.9)));
    const ferryEta = Math.max(24, Math.round((distKm / 48) * 60 + 10));
    options.push({
      mode: "ferry",
      icon: "⛴️",
      label: "跨海轮渡",
      lineBadge: "蛇口母港 · 高速客轮",
      operatingHours: "07:30–21:00",
      operating: ferryOpen,
      closedReason: ferryOpen ? undefined : `当前 ${clockStr} 客轮已收航（07:30 复航）`,
      fareYuan: ferryFare,
      etaMin: ferryEta,
      summary: "伶仃洋高速双体客轮 · 观海景直抵滨海码头",
      rideKind: "teleport_transit",
    });
  }

  // 7. Conventional Train (K/Z/T — ONLY for long-haul cross-city >= 45 km!)
  if (isLongHaulRail) {
    const trainCode = h >= 22 || h < 6 ? "Z186 夜班特快" : "K9218 城际普快";
    const trainFare = Math.min(75, Math.max(24, Math.round(16 + distKm * 0.42)));
    const trainEta = Math.max(25, Math.round((distKm / 95) * 60 + 12));
    options.push({
      mode: "train",
      icon: "🚂",
      label: "普速火车",
      lineBadge: trainCode,
      operatingHours: "24 小时（含夜班列车）",
      operating: true,
      fareYuan: trainFare,
      etaMin: trainEta,
      summary: "长途跨城普速铁路（深圳站 / 广州站 / 惠州站直达）",
      recommended: false,
      rideKind: "teleport_transit",
    });
  }

  // 8. Low-Altitude eVTOL Air Taxi / Aviation (only for >= 8 km trips, 06:00-24:00)
  if (distKm >= 8) {
    const flightOpen = inWindow(h, 6.0, 24.0);
    const isEvtol = distKm < 45;
    const flightFare = isEvtol ? Math.round(168 + distKm * 4.2) : Math.min(680, Math.round(280 + distKm * 3.5));
    const flightEta = Math.max(5, Math.round((distKm / (isEvtol ? 180 : 480)) * 60 + 4));
    options.push({
      mode: "flight",
      icon: "✈️",
      label: isEvtol ? "低空快线 / 直升机" : "湾区民航 / 低空专线",
      lineBadge: isEvtol ? "湾区 eVTOL 空的" : "宝安/白云/赤鱲角航线",
      operatingHours: "06:00–24:00",
      operating: flightOpen,
      closedReason: flightOpen ? undefined : `当前 ${clockStr} 夜间宵禁暂停起降（06:00 恢复）`,
      fareYuan: flightFare,
      etaMin: flightEta,
      summary: isEvtol ? "空中走廊直飞目的地起降坪 · 零拥堵俯瞰湾区" : "大湾区五大机场快线 · 极速跨城飞行",
      rideKind: "teleport_transit",
    });
  }

  // Sort: recommended first, then operating before closed, then fastest ETA
  return options.sort((a, b) => {
    if (Boolean(a.recommended) !== Boolean(b.recommended)) return a.recommended ? -1 : 1;
    if (a.operating !== b.operating) return a.operating ? -1 : 1;
    return a.etaMin - b.etaMin;
  });
}
