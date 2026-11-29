export function nearestWowPhotoPlace(
  sites: ReadonlyArray<{ id: string; name: string; x: number; z: number; radius: number }>,
  x: number,
  z: number,
  cardTitle: string | null,
): string {
  let bestName = "";
  let bestD = Infinity;
  for (const site of sites) {
    if (!site.id.startsWith("gba-pack-sz-wow-")) continue;
    const d = Math.hypot(site.x - x, site.z - z);
    const reach = Math.max(12, site.radius);
    if (d <= reach && d < bestD) {
      bestD = d;
      bestName = site.name;
    }
  }
  if (bestName) return bestName;
  if (cardTitle && cardTitle.includes("世界之窗")) return cardTitle;
  return "世界之窗园区";
}

export interface ParkPhoto {
  id: string;
  place: string;
  takenAt: number;
  png: string;
  savedPath?: string;
}

/**
 * Trip label for a photo caption / filename. 世界之窗 photos keep their
 * exact existing label; anything else is a generic 湾区打卡 so a street or
 * scenic-viewpoint photo is no longer mis-captioned "世界之窗游园".
 */
export function photoCaptionLabel(place: string): string {
  return place.includes("世界之窗") ? "世界之窗游园" : "湾区打卡";
}

/** Filename prefix for photos and clips. 世界之窗 keeps its exact existing "世界之窗" prefix. */
export function photoFilePrefix(place: string): string {
  return place.includes("世界之窗") ? "世界之窗" : "湾区打卡";
}

export function composeParkPhoto(frameUrl: string, place: string, when = new Date(), captionLabel?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const out = document.createElement("canvas");
      out.width = 1280;
      out.height = 820;
      const ctx = out.getContext("2d");
      if (!ctx) {
        reject(new Error("no canvas"));
        return;
      }
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(0, 0, out.width, out.height);
      ctx.drawImage(img, 28, 28, 1224, 688);
      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 32px 'PingFang SC', 'Microsoft YaHei', sans-serif";
      ctx.fillText(place, 36, 760);
      ctx.fillStyle = "#475569";
      ctx.font = "20px 'PingFang SC', 'Microsoft YaHei', sans-serif";
      ctx.fillText(`${captionLabel ?? photoCaptionLabel(place)} · ${when.toLocaleString("zh-CN")}`, 36, 796);
      resolve(out.toDataURL("image/png"));
    };
    img.onerror = () => reject(new Error("frame"));
    img.src = frameUrl;
  });
}

export function parkPhotoFilename(place: string, takenAt: number): string {
  const stamp = new Date(takenAt).toISOString().slice(0, 19).replace(/[:T]/g, "");
  const safe = place.replace(/[\\/:*?"<>|]/g, "").slice(0, 32);
  return `${photoFilePrefix(place)}-${safe}-${stamp}.png`;
}

export function downloadParkPhoto(png: string, filename: string): void {
  const a = document.createElement("a");
  a.href = png;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** Write a photo or video into ~/Downloads/世界之窗 and return the absolute path. */
export async function saveParkFile(data: Blob | string, filename: string, reveal = false): Promise<string> {
  const blob = typeof data === "string" ? await (await fetch(data)).blob() : data;
  const query = new URLSearchParams({ name: filename });
  if (reveal) query.set("reveal", "1");
  const res = await fetch(`/__park-export?${query}`, { method: "POST", body: blob });
  if (!res.ok) throw new Error("save");
  const json = await res.json() as { path: string };
  return json.path;
}

export async function parkExportDirectory(): Promise<string | null> {
  const res = await fetch("/__park-export");
  if (!res.ok) return null;
  const json = await res.json() as { dir?: string };
  return json.dir ?? null;
}

export interface ParkClip {
  id: string;
  place: string;
  takenAt: number;
  durationMs: number;
  url: string;
  mime: string;
  blob: Blob;
  poster: string;
  savedPath?: string;
}

export const PARK_CLIP_MAX_MS = 30_000;
export const PARK_CLIP_LIMIT = 6;

export function parkClipFilename(place: string, takenAt: number, mime: string): string {
  const stamp = new Date(takenAt).toISOString().slice(0, 19).replace(/[:T]/g, "");
  const safe = place.replace(/[\\/:*?"<>|]/g, "").slice(0, 32);
  const ext = mime.includes("mp4") ? "mp4" : "webm";
  return `${photoFilePrefix(place)}-${safe}-${stamp}.${ext}`;
}

export function downloadParkBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function releaseParkClip(clip: ParkClip): void {
  URL.revokeObjectURL(clip.url);
}
