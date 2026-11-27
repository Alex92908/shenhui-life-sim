/**
 * Real-Time Greater Bay Area (11-City) Clock (Asia/Shanghai UTC+8) & Live Weather
 * powered by Open-Meteo (free, no API key) with 10-minute cache & graceful fallback.
 */
import type { WorldRegionId } from "../cityData";

export interface GbaLiveWeather {
  region: WorldRegionId;
  tempC: number;
  windKmh: number;
  weatherCode: number;
  emoji: string;
  label: string;
  isRaining: boolean;
  fetchedAt: number;
}

const REGION_COORDS: Record<WorldRegionId, { lat: number; lon: number }> = {
  sz: { lat: 22.5431, lon: 114.0579 },
  hk: { lat: 22.3193, lon: 114.1694 },
  mo: { lat: 22.1987, lon: 113.5439 },
  gz: { lat: 23.1291, lon: 113.2644 },
  zh: { lat: 22.2707, lon: 113.5767 },
  fs: { lat: 23.0215, lon: 113.1214 },
  dg: { lat: 23.0207, lon: 113.7518 },
  zs: { lat: 22.5176, lon: 113.3928 },
  hz: { lat: 23.1118, lon: 114.4162 },
  jm: { lat: 22.5787, lon: 113.0819 },
  zq: { lat: 23.0472, lon: 112.4651 },
};

/** Exact Greater Bay Area / Beijing local hour (0–24, Asia/Shanghai UTC+8). */
export function getBeijingHourNow(now = new Date()): number {
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60_000;
  const bj = new Date(utcMs + 8 * 3_600_000);
  return bj.getHours() + bj.getMinutes() / 60 + bj.getSeconds() / 3600;
}

function decodeWmoWeather(code: number): { emoji: string; label: string; isRaining: boolean } {
  if (code === 0) return { emoji: "☀️", label: "晴", isRaining: false };
  if (code <= 2) return { emoji: "⛅", label: "少云", isRaining: false };
  if (code === 3) return { emoji: "☁️", label: "多云", isRaining: false };
  if (code === 45 || code === 48) return { emoji: "🌫️", label: "薄雾", isRaining: false };
  if (code >= 51 && code <= 57) return { emoji: "🌦️", label: "毛毛雨", isRaining: true };
  if (code >= 61 && code <= 67) return { emoji: "🌧️", label: code >= 65 ? "大雨" : "小雨", isRaining: true };
  if (code >= 80 && code <= 82) return { emoji: "🌧️", label: "阵雨", isRaining: true };
  if (code >= 95) return { emoji: "⛈️", label: "雷阵雨", isRaining: true };
  return { emoji: "⛅", label: "晴间多云", isRaining: false };
}

const weatherCache = new Map<WorldRegionId, GbaLiveWeather>();
const CACHE_TTL_MS = 10 * 60_000;

export async function fetchGbaLiveWeather(region: WorldRegionId, force = false): Promise<GbaLiveWeather | null> {
  const cached = weatherCache.get(region);
  if (!force && cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) return cached;

  const { lat, lon } = REGION_COORDS[region] ?? REGION_COORDS.sz;
  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&current=temperature_2m,weather_code,wind_speed_10m&timezone=Asia%2FShanghai`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as {
      current?: { temperature_2m?: number; weather_code?: number; wind_speed_10m?: number };
    };
    const tempC = Math.round(data.current?.temperature_2m ?? 25);
    const code = Number(data.current?.weather_code ?? 1);
    const windKmh = Math.round(data.current?.wind_speed_10m ?? 12);
    const decoded = decodeWmoWeather(code);
    const result: GbaLiveWeather = {
      region,
      tempC,
      windKmh,
      weatherCode: code,
      ...decoded,
      fetchedAt: Date.now(),
    };
    weatherCache.set(region, result);
    return result;
  } catch {
    const fallback: GbaLiveWeather = {
      region,
      tempC: 25,
      windKmh: 11,
      weatherCode: 1,
      emoji: "⛅",
      label: "多云",
      isRaining: false,
      fetchedAt: Date.now(),
    };
    weatherCache.set(region, fallback);
    return fallback;
  }
}
