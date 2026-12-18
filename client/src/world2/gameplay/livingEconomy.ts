/**
 * M12 Living NPC 24-Hour City Schedule & 11-City Dynamic Economy Engine.
 *
 * Pure data-driven simulation (zero duplicated per-city code):
 * - Time-of-day city schedule phase (commute, work, lunch, evening nightlife, late night)
 * - 11-city regional industry price multipliers & live shop inventory stock
 * - NPC consumption & logistics restock ticks + cross-city arbitrage recommendations
 */

import type { WorldRegionId } from "../cityData";

export type CitySchedulePhaseId =
  | "commute_am"
  | "work_am"
  | "lunch"
  | "work_pm"
  | "evening_peak"
  | "late_night";

export interface CitySchedulePhase {
  id: CitySchedulePhaseId;
  label: string;
  npcActivity: string;
  crowdMultiplier: number;
  diningDemandBoost: number;
  retailDemandBoost: number;
}

export type CommodityCategory = "dining" | "electronics" | "luxury" | "coffee" | "produce" | "home";

export interface CommodityMarketEntry {
  category: CommodityCategory;
  name: string;
  basePrice: number;
  livePrice: number;
  priceMultiplier: number;
  stock: number;
  maxStock: number;
  trend: "up" | "down" | "flat";
}

export interface CityEconomySnapshot {
  cityId: WorldRegionId;
  cityName: string;
  phase: CitySchedulePhase;
  markets: CommodityMarketEntry[];
  npcShoppersActive: number;
  arbitrageTip: string;
}

const CITY_LABELS: Record<WorldRegionId, string> = {
  sz: "深圳",
  hk: "香港",
  mo: "澳门",
  gz: "广州",
  zh: "珠海",
  fs: "佛山",
  dg: "东莞",
  zs: "中山",
  hz: "惠州",
  jm: "江门",
  zq: "肇庆",
};

const BASE_COMMODITIES: ReadonlyArray<{ category: CommodityCategory; name: string; basePrice: number; maxStock: number }> = [
  { category: "dining", name: "广式茶点/餐饮", basePrice: 68, maxStock: 120 },
  { category: "coffee", name: "精品咖啡/手打柠檬茶", basePrice: 28, maxStock: 160 },
  { category: "electronics", name: "消费电子/无人机配件", basePrice: 680, maxStock: 80 },
  { category: "luxury", name: "免税美妆/名表箱包", basePrice: 1450, maxStock: 50 },
  { category: "produce", name: "岭南生鲜/海产果蔬", basePrice: 52, maxStock: 140 },
  { category: "home", name: "家居家电/日用百货", basePrice: 240, maxStock: 100 },
];

/** Authentic 11-city industrial supply advantage multipliers (<1 = abundant/cheaper, >1 = higher demand). */
const CITY_INDUSTRY_FACTORS: Record<WorldRegionId, Partial<Record<CommodityCategory, number>>> = {
  sz: { electronics: 0.86, coffee: 1.08, luxury: 1.12, home: 1.04 },
  hk: { luxury: 0.84, dining: 1.18, coffee: 1.15, produce: 1.22 },
  mo: { luxury: 0.86, dining: 1.14, coffee: 1.10, home: 1.12 },
  gz: { dining: 0.88, home: 0.92, electronics: 0.96, produce: 0.94 },
  zh: { produce: 0.90, dining: 0.95, luxury: 1.05 },
  fs: { home: 0.84, dining: 0.86, electronics: 0.94 },
  dg: { electronics: 0.88, home: 0.86, coffee: 0.95 },
  zs: { home: 0.88, produce: 0.90, dining: 0.92 },
  hz: { produce: 0.82, dining: 0.90, electronics: 0.95 },
  jm: { produce: 0.84, dining: 0.88, home: 0.92 },
  zq: { produce: 0.80, dining: 0.86, home: 0.94 },
};

export function getCitySchedulePhase(hour: number): CitySchedulePhase {
  const safeHour = Number.isFinite(hour) ? hour : 12;
  const h = ((safeHour % 24) + 24) % 24;
  if (h >= 6 && h < 9) {
    return {
      id: "commute_am",
      label: "早高峰通勤",
      npcActivity: "上班族涌向地铁与写字楼，早餐档与咖啡店排起长队",
      crowdMultiplier: 1.15,
      diningDemandBoost: 1.08,
      retailDemandBoost: 0.96,
    };
  }
  if (h >= 9 && h < 12) {
    return {
      id: "work_am",
      label: "上午办公商贸",
      npcActivity: "写字楼与园区高效运转，快递外卖骑手穿梭街区",
      crowdMultiplier: 0.90,
      diningDemandBoost: 0.96,
      retailDemandBoost: 1.00,
    };
  }
  if (h >= 12 && h < 14) {
    return {
      id: "lunch",
      label: "午间餐饮高峰",
      npcActivity: "茶楼、快餐与商圈食肆满座，外卖单量暴涨",
      crowdMultiplier: 1.22,
      diningDemandBoost: 1.16,
      retailDemandBoost: 1.04,
    };
  }
  if (h >= 14 && h < 18) {
    return {
      id: "work_pm",
      label: "下午物流与消费",
      npcActivity: "下午茶订单升温，商超与货运车队持续补货",
      crowdMultiplier: 0.98,
      diningDemandBoost: 1.02,
      retailDemandBoost: 1.06,
    };
  }
  if (h >= 18 && h < 21.5) {
    return {
      id: "evening_peak",
      label: "晚间商圈与夜生活",
      npcActivity: "下班人潮涌向商圈夜市、酒吧、舞厅与海滨步道",
      crowdMultiplier: 1.28,
      diningDemandBoost: 1.14,
      retailDemandBoost: 1.15,
    };
  }
  return {
    id: "late_night",
    label: "深夜静谧与宵夜",
    npcActivity: "多数市民归家休息，烧烤大排档与夜班网约车仍在运行",
    crowdMultiplier: 0.56,
    diningDemandBoost: 0.92,
    retailDemandBoost: 0.88,
  };
}

export function evaluateCityEconomy(cityId: WorldRegionId, hour: number, daySeed = 1): CityEconomySnapshot {
  const safeHour = Number.isFinite(hour) ? hour : 12;
  const safeDay = Number.isFinite(daySeed) ? daySeed : 1;
  const phase = getCitySchedulePhase(safeHour);
  const factors = CITY_INDUSTRY_FACTORS[cityId] ?? {};
  const wave = Math.sin((safeHour + safeDay * 3.7) * 0.45);

  const markets: CommodityMarketEntry[] = BASE_COMMODITIES.map((c, idx) => {
    const cityFactor = factors[c.category] ?? 1.0;
    const timeBoost =
      c.category === "dining" || c.category === "coffee"
        ? phase.diningDemandBoost
        : phase.retailDemandBoost;
    const micro = 1 + Math.sin(wave + idx * 1.15) * 0.04;
    const mult = Number((cityFactor * timeBoost * micro).toFixed(2));
    const livePrice = Math.max(5, Math.round(c.basePrice * mult));
    const depletion = Math.min(0.68, Math.max(0.12, (timeBoost - 0.82) * 1.25 + ((idx * 17 + safeDay * 11) % 23) / 100));
    const stock = Math.max(8, Math.round(c.maxStock * (1 - depletion)));
    const trend: "up" | "down" | "flat" = mult > 1.06 ? "up" : mult < 0.93 ? "down" : "flat";
    return {
      category: c.category,
      name: c.name,
      basePrice: c.basePrice,
      livePrice,
      priceMultiplier: mult,
      stock,
      maxStock: c.maxStock,
      trend,
    };
  });

  // Compute one clear cross-city arbitrage hint
  const cheapest = [...markets].sort((a, b) => a.priceMultiplier - b.priceMultiplier)[0]!;
  const bestSellCity: WorldRegionId =
    cheapest.category === "electronics"
      ? "hk"
      : cheapest.category === "luxury"
        ? "sz"
        : cheapest.category === "produce"
          ? "hk"
          : cheapest.category === "home"
            ? "mo"
            : "hk";
  const arbitrageTip =
    bestSellCity !== cityId
      ? `📈 跨城行情：当前${CITY_LABELS[cityId]}【${cheapest.name}】处于低位（¥${cheapest.livePrice}），跨城运往${CITY_LABELS[bestSellCity]}溢价约 +18%~28%`
      : `📈 跨城行情：当前${CITY_LABELS[cityId]}消费需求旺盛，适合开展餐饮、配送与商贸服务`;

  return {
    cityId,
    cityName: CITY_LABELS[cityId] ?? "深圳",
    phase,
    markets,
    npcShoppersActive: Math.round(42 * phase.crowdMultiplier + (safeDay % 9)),
    arbitrageTip,
  };
}

export interface CargoSlot {
  qty: number;
  avgCost: number;
}

export type TradeCargoMap = Partial<Record<CommodityCategory, CargoSlot>>;

const CARGO_STORAGE_KEY = "world2-gba-trade-cargo-v1";

export function loadTradeCargo(): TradeCargoMap {
  try {
    const raw = localStorage.getItem(CARGO_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as TradeCargoMap;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function saveTradeCargo(cargo: TradeCargoMap): void {
  try {
    localStorage.setItem(CARGO_STORAGE_KEY, JSON.stringify(cargo));
  } catch {}
}

export function executeBuyCommodity(
  cargo: TradeCargoMap,
  entry: CommodityMarketEntry,
  qty: number,
  playerMoney: number,
  cityName: string,
): { ok: boolean; nextCargo: TradeCargoMap; deltaMoney: number; toast: string } {
  const count = Math.max(1, Math.min(qty, entry.stock));
  const totalCost = entry.livePrice * count;
  if (playerMoney < totalCost) {
    return {
      ok: false,
      nextCargo: cargo,
      deltaMoney: 0,
      toast: `💰 余额不足！购买 ${count} 件【${entry.name}】需 ¥${totalCost}（当前 ¥${playerMoney}）`,
    };
  }
  const prev = cargo[entry.category] ?? { qty: 0, avgCost: 0 };
  const newQty = prev.qty + count;
  const newAvg = Math.round((prev.qty * prev.avgCost + totalCost) / newQty);
  const nextCargo: TradeCargoMap = { ...cargo, [entry.category]: { qty: newQty, avgCost: newAvg } };
  saveTradeCargo(nextCargo);
  return {
    ok: true,
    nextCargo,
    deltaMoney: -totalCost,
    toast: `📦 已在${cityName}进货 ${count} 件【${entry.name}】（-¥${totalCost} · 均价 ¥${newAvg}），前往高价城市卖出即可套利！`,
  };
}

export function executeSellCommodity(
  cargo: TradeCargoMap,
  entry: CommodityMarketEntry,
  cityName: string,
): { ok: boolean; nextCargo: TradeCargoMap; deltaMoney: number; profit: number; toast: string } {
  const prev = cargo[entry.category];
  if (!prev || prev.qty <= 0) {
    return { ok: false, nextCargo: cargo, deltaMoney: 0, profit: 0, toast: `当前随身货箱没有【${entry.name}】可出售` };
  }
  const revenue = entry.livePrice * prev.qty;
  const profit = (entry.livePrice - prev.avgCost) * prev.qty;
  const nextCargo: TradeCargoMap = { ...cargo };
  delete nextCargo[entry.category];
  saveTradeCargo(nextCargo);
  const profitTxt = profit >= 0 ? `净赚 +¥${profit}` : `亏损 ¥${Math.abs(profit)}`;
  return {
    ok: true,
    nextCargo,
    deltaMoney: revenue,
    profit,
    toast: `💰 已在${cityName}售出 ${prev.qty} 件【${entry.name}】，到账 +¥${revenue}（${profitTxt}）！`,
  };
}

