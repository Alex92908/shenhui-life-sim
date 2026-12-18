// Bay Area Life 2.0 — Customizable GTA / Sleeping Dogs style keybindings.

export type KeyActionId =
  | "interact"
  | "attack"
  | "reload"
  | "cycleWeapon"
  | "camera"
  | "horn"
  | "headlights"
  | "wipers"
  | "driverDoor"
  | "vehicleRecovery"
  | "autopilot"
  | "map"
  | "night"
  | "weather"
  | "underground"
  | "firework"
  | "keybinds";

export interface KeyActionMeta {
  id: KeyActionId;
  label: string;
  group: "foot" | "vehicle" | "combat" | "world";
  defaultKey: string;
  note?: string;
}

export const KEY_ACTION_LIST: readonly KeyActionMeta[] = [
  { id: "interact", label: "主交互 / 上下车 / 进门", group: "foot", defaultKey: "f", note: "同时兼容 E / Enter" },
  { id: "camera", label: "切换镜头视角", group: "foot", defaultKey: "v", note: "标准过肩 / 近景 / 广角 / 第一人称 FPP" },
  { id: "horn", label: "车辆鸣笛", group: "vehicle", defaultKey: "h" },
  { id: "headlights", label: "车灯：近光 / 远光 / 关闭", group: "vehicle", defaultKey: "l" },
  { id: "wipers", label: "车窗雨刮", group: "vehicle", defaultKey: "b" },
  { id: "driverDoor", label: "开关主驾车门", group: "vehicle", defaultKey: "o" },
  { id: "vehicleRecovery", label: "车辆脱困上路", group: "vehicle", defaultKey: "y" },
  { id: "autopilot", label: "L4 自动驾驶开关", group: "vehicle", defaultKey: "p" },
  { id: "attack", label: "出招 / 射击开火", group: "combat", defaultKey: "j", note: "同时支持鼠标左键点击" },
  { id: "reload", label: "枪械换弹", group: "combat", defaultKey: "r" },
  { id: "cycleWeapon", label: "切换随身武器", group: "combat", defaultKey: "q", note: "也支持数字键 1-9" },
  { id: "firework", label: "燃放庆祝烟花", group: "combat", defaultKey: "k" },
  { id: "map", label: "打开 / 关闭整片地图", group: "world", defaultKey: "m" },
  { id: "night", label: "切换昼夜", group: "world", defaultKey: "n" },
  { id: "weather", label: "切换晴雨天气", group: "world", defaultKey: "t" },
  { id: "underground", label: "地下地铁透视", group: "world", defaultKey: "u" },
  { id: "keybinds", label: "打开键位指南与改键", group: "world", defaultKey: "?" },
] as const;

export type KeyBindingsMap = Record<KeyActionId, string>;

const STORAGE_KEY = "shenhui.world2.keybindings.v1";

export function defaultKeyBindings(): KeyBindingsMap {
  const out = {} as KeyBindingsMap;
  for (const item of KEY_ACTION_LIST) out[item.id] = item.defaultKey;
  return out;
}

let cachedBindings: KeyBindingsMap | null = null;

export function getKeyBindings(): KeyBindingsMap {
  if (cachedBindings) return cachedBindings;
  const base = defaultKeyBindings();
  try {
    if (typeof localStorage !== "undefined") {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Record<KeyActionId, string>>;
        for (const item of KEY_ACTION_LIST) {
          const val = parsed[item.id];
          if (typeof val === "string" && val.length > 0 && val.length <= 16) {
            base[item.id] = val.toLowerCase();
          }
        }
      }
    }
  } catch {
    // ignore storage errors
  }
  cachedBindings = base;
  return base;
}

export function setKeyBinding(action: KeyActionId, rawKey: string): KeyBindingsMap {
  const normalized = normalizeKey(rawKey);
  const next: KeyBindingsMap = { ...getKeyBindings(), [action]: normalized };
  cachedBindings = next;
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore storage errors
  }
  return next;
}

export function resetKeyBindings(): KeyBindingsMap {
  const next = defaultKeyBindings();
  cachedBindings = next;
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
  return next;
}

export function normalizeKey(key: string): string {
  if (key === " ") return "space";
  return key.toLowerCase();
}

export function matchesKeyAction(key: string, action: KeyActionId): boolean {
  const k = normalizeKey(key);
  const bound = getKeyBindings()[action];
  if (k === bound) return true;
  if (action === "interact" && (k === "e" || k === "enter")) return true;
  return false;
}

export function formatKeyLabel(key: string): string {
  const k = key.toLowerCase();
  if (k === "space" || k === " ") return "Space";
  if (k === "enter") return "Enter";
  if (k === "escape") return "Esc";
  if (k === "shift") return "Shift";
  if (k === "tab") return "Tab";
  if (k.length === 1) return k.toUpperCase();
  return k;
}
