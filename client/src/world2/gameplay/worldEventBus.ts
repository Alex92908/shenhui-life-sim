/**
 * GTA 6 / RDR2 / BotW-Inspired Systemic World Event Bus & Reaction Engine (`#world2`)
 *
 * Centralizes spatial world stimuli (`aim_threat`, `gunshot`, `melee_hit`, `vehicle_damage`,
 * `explosion`, `police_resist`, `vehicle_honk`) so NPCs, Police, Fire, Vehicles, and HUD
 * react coherently with zero dead/silent interactions and built-in anti-spam cooldowns.
 */

export type WorldEventType =
  | "aim_threat"
  | "gunshot"
  | "melee_hit"
  | "pedestrian_injury"
  | "vehicle_damage"
  | "explosion"
  | "police_resist"
  | "vehicle_honk"
  | "construction_noise"
  | "wildlife_attack";

export interface WorldEvent {
  type: WorldEventType;
  pos: { x: number; y?: number; z: number };
  radius: number;
  severity: number; // 0..1
  damage?: number;
  actorName?: string;
  retaliates?: boolean;
  timestamp: number;
}

export type WorldEventListener = (event: WorldEvent) => void;

export interface WorldEventBus {
  emit(event: Omit<WorldEvent, "timestamp">): void;
  on(type: WorldEventType | "*", listener: WorldEventListener): () => void;
  /** Tracks continuous gun-pointing duration so witnesses call 110 if player threatens civilians for >2.2s. */
  recordAimThreat(pos: { x: number; z: number }, dt: number, threatening: boolean): boolean;
  clear(): void;
}

export function createWorldEventBus(): WorldEventBus {
  const listeners = new Map<WorldEventType | "*", Set<WorldEventListener>>();
  const lastEmitAt = new Map<WorldEventType, number>();
  let aimThreatHoldSec = 0;
  let lastWitnessReportAt = -Infinity;

  const MIN_COOLDOWN_MS: Partial<Record<WorldEventType, number>> = {
    aim_threat: 450,
    vehicle_honk: 800,
  };

  return {
    emit(partial) {
      const now = performance.now();
      const cd = MIN_COOLDOWN_MS[partial.type] ?? 0;
      if (cd > 0 && now - (lastEmitAt.get(partial.type) ?? -Infinity) < cd) return;
      lastEmitAt.set(partial.type, now);
      const event: WorldEvent = { ...partial, timestamp: now };
      const exact = listeners.get(event.type);
      if (exact) {
        for (const fn of exact) fn(event);
      }
      const wildcard = listeners.get("*");
      if (wildcard) {
        for (const fn of wildcard) fn(event);
      }
    },
    on(type, listener) {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(listener);
      return () => {
        set?.delete(listener);
      };
    },
    recordAimThreat(pos, dt, threatening) {
      if (!threatening) {
        aimThreatHoldSec = Math.max(0, aimThreatHoldSec - dt * 1.5);
        return false;
      }
      aimThreatHoldSec += dt;
      this.emit({ type: "aim_threat", pos, radius: 15, severity: 0.55 });
      const now = performance.now();
      if (aimThreatHoldSec >= 2.2 && now - lastWitnessReportAt > 16_000) {
        lastWitnessReportAt = now;
        aimThreatHoldSec = 0;
        return true;
      }
      return false;
    },
    clear() {
      listeners.clear();
      lastEmitAt.clear();
      aimThreatHoldSec = 0;
    },
  };
}
