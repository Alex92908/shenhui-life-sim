/** Lightweight survival needs for the Stage 2 life loop. Values are 0–100. */
export interface Needs {
  readonly hunger: number;
  readonly energy: number;
  readonly mood: number;
  readonly speedMultiplier: number;
  tick(gameHours: number, moving: boolean, indoors: boolean): void;
  eat(): void;
  rest(): void;
  enjoy(hungerGain: number, moodGain: number): void;
  /** Hunger, energy and mood deltas. Each one is clamped to 0–100. */
  adjust(hungerDelta: number, energyDelta: number, moodDelta: number): void;
  snapshot(): { hunger: number; energy: number; mood: number };
}

export function getWalkingCondition(hunger: number, energy: number) {
  const hungry = hunger < 15;
  const tired = energy < 20;
  return { hungry, tired, speedMultiplier: 1 };
}

export function createNeeds(saved: Partial<{ hunger: number; energy: number; mood: number }> = {}): Needs {
  let hunger = clamp(saved.hunger, 76);
  let energy = clamp(saved.energy, 82);
  let mood = clamp(saved.mood, 72);
  return {
    get hunger() { return hunger; },
    get energy() { return energy; },
    get mood() { return mood; },
    get speedMultiplier() {
      return getWalkingCondition(hunger, energy).speedMultiplier;
    },
    tick(gameHours, moving, indoors) {
      if (!Number.isFinite(gameHours) || gameHours <= 0) return;
      hunger = Math.max(0, hunger - gameHours * 0.8);
      energy = Math.max(0, Math.min(100, energy + gameHours * (indoors && !moving ? 0.4 : moving ? -1.1 : -0.25)));
      if (hunger < 20) mood = Math.max(0, mood - gameHours * 1.3);
      if (energy < 15) mood = Math.max(0, mood - gameHours * 0.8);
    },
    eat() {
      hunger = Math.min(100, hunger + 34);
      mood = Math.min(100, mood + 4);
    },
    enjoy(hungerGain, moodGain) {
      hunger = Math.min(100, hunger + Math.max(0, hungerGain));
      mood = Math.min(100, mood + Math.max(0, moodGain));
    },
    adjust(hungerDelta, energyDelta, moodDelta) {
      hunger = clamp(hunger + hungerDelta, hunger);
      energy = clamp(energy + energyDelta, energy);
      mood = clamp(mood + moodDelta, mood);
    },
    rest() {
      energy = Math.min(100, energy + 18);
      mood = Math.min(100, mood + 2);
    },
    snapshot() { return { hunger, energy, mood }; },
  };
}

function clamp(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : fallback;
}
