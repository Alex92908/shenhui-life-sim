import type { WorldRegionId } from "../cityData";
import { GBA_LANDMARK_SITES, LANDMARK_GLB_PATHS } from "./gbaLandmarks";
import { loadProBlocksManifest } from "./gbaProBlocks";

export const GBA_PACK_CACHE_NAME = "world2-gba-building-packs-v1";

export const GBA_CITY_ORDER: readonly WorldRegionId[] = [
  "sz",
  "hk",
  "gz",
  "mo",
  "zh",
  "fs",
  "dg",
  "zs",
  "hz",
  "jm",
  "zq",
];

export const GBA_CITY_LABELS: Record<WorldRegionId, string> = {
  sz: "深圳",
  hk: "香港",
  gz: "广州",
  mo: "澳门",
  zh: "珠海",
  fs: "佛山",
  dg: "东莞",
  zs: "中山",
  hz: "惠州",
  jm: "江门",
  zq: "肇庆",
};

export interface CityBuildingPackInfo {
  region: WorldRegionId;
  cityName: string;
  landmarkNames: string[];
  urls: string[];
  estimatedKb: number;
}

function normalizeAssetUrl(relPath: string): string {
  if (typeof window === "undefined") return relPath;
  try {
    return new URL(relPath, window.location.href).href;
  } catch {
    return relPath;
  }
}

export function getCityBuildingPacks(): CityBuildingPackInfo[] {
  return GBA_CITY_ORDER.map((region) => {
    const sites = GBA_LANDMARK_SITES.filter((s) => s.region === region);
    const urlSet = new Set<string>();
    const landmarkNames: string[] = [];
    for (const s of sites) {
      landmarkNames.push(s.name);
      const p = s.customGlbUrl || LANDMARK_GLB_PATHS[s.archetype];
      if (p) urlSet.add(p);
    }
    const urls = [...urlSet];
    // Average Draco-compressed iconic GLB size (~35 KB across pack100 + core landmarks)
    const estimatedKb = Math.max(40, urls.length * 38);
    return {
      region,
      cityName: GBA_CITY_LABELS[region],
      landmarkNames,
      urls,
      estimatedKb,
    };
  });
}

export function formatPackSize(kb: number): string {
  if (kb >= 1024) return `${(kb / 1024).toFixed(1)} MB`;
  return `${Math.round(kb)} KB`;
}

export async function inspectCachedCityPacks(): Promise<Record<WorldRegionId, boolean>> {
  const result = {} as Record<WorldRegionId, boolean>;
  for (const r of GBA_CITY_ORDER) result[r] = false;
  if (typeof window === "undefined" || !("caches" in window)) return result;
  try {
    const cache = await window.caches.open(GBA_PACK_CACHE_NAME);
    const packs = getCityBuildingPacks();
    await Promise.all(
      packs.map(async (pack) => {
        if (pack.urls.length === 0) {
          result[pack.region] = true;
          return;
        }
        const checks = await Promise.all(
          pack.urls.map((u) => cache.match(normalizeAssetUrl(u))),
        );
        result[pack.region] = checks.every(Boolean);
      }),
    );
  } catch {
    // Ignore restricted cache environments
  }
  return result;
}

async function cacheUrlsBatched(
  urls: string[],
  cache: Cache | null,
  onStep: (done: number) => void,
  concurrency = 12,
): Promise<void> {
  let done = 0;
  for (let i = 0; i < urls.length; i += concurrency) {
    const batch = urls.slice(i, i + concurrency);
    await Promise.all(
      batch.map(async (rel) => {
        const fullUrl = normalizeAssetUrl(rel);
        try {
          const existing = cache ? await cache.match(fullUrl) : null;
          if (!existing) {
            const res = await fetch(fullUrl);
            if (res.ok && cache) {
              await cache.put(fullUrl, res.clone());
            }
          }
        } catch {
          // Continue caching remaining assets
        }
        done++;
      }),
    );
    onStep(done);
  }
}

export async function downloadCityPack(
  region: WorldRegionId,
  onProgress?: (pct: number) => void,
): Promise<boolean> {
  const pack = getCityBuildingPacks().find((p) => p.region === region);
  const manifest = await loadProBlocksManifest();
  const proUrls = (manifest?.blocks ?? []).filter((b) => b.region === region).map((b) => b.url);
  const allUrls = [...(pack?.urls ?? []), ...proUrls];
  if (allUrls.length === 0) {
    onProgress?.(100);
    return true;
  }
  const hasCache = typeof window !== "undefined" && "caches" in window;
  const cache = hasCache ? await window.caches.open(GBA_PACK_CACHE_NAME).catch(() => null) : null;
  await cacheUrlsBatched(allUrls, cache, (done) => {
    onProgress?.(Math.round((done / allUrls.length) * 100));
  });
  return true;
}

export async function downloadAllCityPacks(
  onProgress?: (pct: number, currentCity: string) => void,
): Promise<boolean> {
  const packs = getCityBuildingPacks();
  const manifest = await loadProBlocksManifest();
  const proBlocks = manifest?.blocks ?? [];
  const totalUrls = packs.reduce((sum, p) => sum + p.urls.length, 0) + proBlocks.length;
  if (totalUrls === 0) {
    onProgress?.(100, "全湾区");
    return true;
  }
  const hasCache = typeof window !== "undefined" && "caches" in window;
  const cache = hasCache ? await window.caches.open(GBA_PACK_CACHE_NAME).catch(() => null) : null;
  let globalDone = 0;
  for (const pack of packs) {
    const cityUrls = [
      ...pack.urls,
      ...proBlocks.filter((b) => b.region === pack.region).map((b) => b.url),
    ];
    let prevCityDone = 0;
    await cacheUrlsBatched(cityUrls, cache, (cityDone) => {
      globalDone += cityDone - prevCityDone;
      prevCityDone = cityDone;
      onProgress?.(Math.round((globalDone / totalUrls) * 100), pack.cityName);
    });
  }
  return true;
}

export async function clearCityPackCache(region?: WorldRegionId): Promise<void> {
  if (typeof window === "undefined" || !("caches" in window)) return;
  try {
    if (!region) {
      await window.caches.delete(GBA_PACK_CACHE_NAME);
      return;
    }
    const cache = await window.caches.open(GBA_PACK_CACHE_NAME);
    const pack = getCityBuildingPacks().find((p) => p.region === region);
    if (!pack) return;
    await Promise.all(pack.urls.map((u) => cache.delete(normalizeAssetUrl(u))));
  } catch {
    // Ignore
  }
}
