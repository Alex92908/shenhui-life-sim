/** Shared local player id for the 1.0 life sim and the streamed 3D world. */
const WORLD2_ID_KEY = "shhr-world2-player-v1";
const LEGACY_SAVE_KEY = "shhr-pc-save-v1";

export interface LocalPlayerIdentity {
  playerId: string;
  name: string;
}

export function localPlayerId(): string {
  return localPlayerIdentity().playerId;
}

export function localLegacyBalance(playerId: string): number | undefined {
  try {
    const envelope: unknown = JSON.parse(localStorage.getItem(LEGACY_SAVE_KEY) ?? "null");
    if (!envelope || typeof envelope !== "object" || Array.isArray(envelope)) return undefined;
    const record = envelope as Record<string, unknown>;
    const profile = record.profile;
    const game = record.gs;
    if (!profile || typeof profile !== "object" || Array.isArray(profile) || !game || typeof game !== "object" || Array.isArray(game)) return undefined;
    if ((profile as Record<string, unknown>).playerId !== playerId) return undefined;
    const money = (game as Record<string, unknown>).money;
    return typeof money === "number" && Number.isFinite(money) && money >= 0 ? Math.floor(money) : undefined;
  } catch {
    return undefined;
  }
}

export function localPlayerIdentity(): LocalPlayerIdentity {
  try {
    const envelope: unknown = JSON.parse(localStorage.getItem(LEGACY_SAVE_KEY) ?? "null");
    if (envelope && typeof envelope === "object" && !Array.isArray(envelope)) {
      const profile = (envelope as Record<string, unknown>).profile;
      if (profile && typeof profile === "object" && !Array.isArray(profile)) {
        const p = profile as Record<string, unknown>;
        if (isPlayerId(p.playerId)) {
          const identity = { playerId: p.playerId, name: typeof p.name === "string" && p.name.trim() ? p.name.trim().slice(0, 12) : "湾区居民" };
          localStorage.setItem(WORLD2_ID_KEY, JSON.stringify(identity));
          return identity;
        }
      }
    }
    const stored: unknown = JSON.parse(localStorage.getItem(WORLD2_ID_KEY) ?? "null");
    if (stored && typeof stored === "object" && !Array.isArray(stored)) {
      const value = stored as Record<string, unknown>;
      if (isPlayerId(value.playerId)) return {
        playerId: value.playerId,
        name: typeof value.name === "string" && value.name.trim() ? value.name.trim().slice(0, 12) : "湾区居民",
      };
    }
    const playerId = newPlayerId();
    const identity = { playerId, name: `湾区居民${String(Math.floor(Math.random() * 10_000)).padStart(4, "0")}` };
    localStorage.setItem(WORLD2_ID_KEY, JSON.stringify(identity));
    return identity;
  } catch {
    return { playerId: newPlayerId(), name: "湾区居民" };
  }
}

function isPlayerId(value: unknown): value is string {
  return typeof value === "string" && value.length >= 4 && value.length <= 64;
}

function newPlayerId(): string {
  try { return crypto.randomUUID(); }
  catch { return `p-${Date.now()}-${Math.floor(Math.random() * 1e9)}`; }
}
