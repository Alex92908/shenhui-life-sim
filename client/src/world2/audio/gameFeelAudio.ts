/**
 * Zero-dependency WebAudio procedural SFX synthesizer for Bay Area Life 2.0 (#world2):
 * - Tabletop Parlor SFX: ivory mahjong clack, wood stone tap, card snap, chip clink, bomb boom, win fanfare
 * - 3D Outdoor SFX: gait-synced horse hoofbeats, whitewater rafting splashes, hot spring chimes
 * - Live 3D Club SFX: 4-on-the-floor electronic kick & synth stab synced to rhythm beat hits
 * Safely no-ops in headless Node unit tests where AudioContext is unavailable.
 */

let sharedCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedCtx) {
    try {
      sharedCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (sharedCtx.state === "suspended") {
    void sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

function playTone(
  freq: number,
  endFreq: number,
  durationSec: number,
  type: OscillatorType = "sine",
  gainPeak = 0.14,
  delaySec = 0,
): void {
  const ctx = getCtx();
  if (!ctx) return;
  const t = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(30, freq), t);
  if (endFreq !== freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), t + durationSec);
  }
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(gainPeak, t + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + durationSec);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t);
  osc.stop(t + durationSec + 0.02);
}

function playNoiseBurst(durationSec: number, filterFreq: number, q: number, gainPeak: number, delaySec = 0): void {
  const ctx = getCtx();
  if (!ctx) return;
  const t = ctx.currentTime + delaySec;
  const sampleCount = Math.max(128, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < sampleCount; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.4));
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(filterFreq, t);
  filter.Q.setValueAtTime(q, t);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(gainPeak, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + durationSec);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  src.start(t);
  src.stop(t + durationSec + 0.02);
}

/** Crisp ivory Mahjong tile clack on green felt. */
export function playTileClack(delaySec = 0): void {
  playNoiseBurst(0.055, 2400, 3.2, 0.16, delaySec);
  playTone(1350, 720, 0.045, "triangle", 0.08, delaySec);
}

/** Dramatic chime for Mahjong 吃/碰/杠/胡 calls. */
export function playMahjongCall(kind: "chi" | "pong" | "kong" | "hu"): void {
  if (kind === "hu") {
    playWinFanfare();
    return;
  }
  const base = kind === "kong" ? 660 : kind === "pong" ? 554 : 494;
  playTileClack(0);
  playTone(base, base * 1.25, 0.16, "triangle", 0.14, 0.02);
  playTone(base * 1.5, base * 1.5, 0.2, "sine", 0.1, 0.1);
}

/** Crisp wooden stone / piece tap for Gomoku, Go, Xiangqi & Chess. */
export function playWoodStoneTap(): void {
  playTone(460, 180, 0.055, "triangle", 0.15);
  playNoiseBurst(0.035, 1600, 2.5, 0.09);
}

/** Crisp playing card flick/snap for DouDizhu, Hold'em & 21 Blackjack. */
export function playCardSnap(delaySec = 0): void {
  playNoiseBurst(0.048, 3200, 1.8, 0.12, delaySec);
}

/** Casino poker chip clink for raises, calls & double downs. */
export function playChipClink(): void {
  playTone(2800, 2650, 0.06, "sine", 0.09, 0);
  playTone(3450, 3300, 0.07, "sine", 0.08, 0.04);
}

/** Explosive bass boom for DouDizhu Bomb / Rocket. */
export function playBombBlast(): void {
  playTone(140, 36, 0.36, "sawtooth", 0.18, 0);
  playNoiseBurst(0.28, 420, 0.9, 0.22, 0.02);
}

/** Celebratory ascending arpeggio on any game victory. */
export function playWinFanfare(): void {
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((f, i) => playTone(f, f, 0.22, "triangle", 0.12, i * 0.085));
}

/** Rhythmic horse hoofbeat clop on turf/earth. */
export function playHoofbeat(alternate = false): void {
  playTone(alternate ? 195 : 165, 72, 0.065, "triangle", 0.11);
  playNoiseBurst(0.05, alternate ? 980 : 820, 2.2, 0.08);
}

/** Whitewater rafting splash / bow wave burst. */
export function playWaterSplash(heavy = false): void {
  playNoiseBurst(heavy ? 0.34 : 0.18, heavy ? 780 : 1150, 0.85, heavy ? 0.16 : 0.08);
}

/** Electronic nightclub kick + synth chord stab for 3D Dance Floor rhythm mode. */
export function playClubBeat(hitGrade?: "perfect" | "good" | "miss"): void {
  // Punchy 4-on-the-floor kick
  playTone(135, 42, 0.14, "sine", 0.18);
  if (hitGrade === "perfect") {
    playTone(587.33, 880, 0.18, "triangle", 0.12, 0.01);
  } else if (hitGrade === "good") {
    playTone(440, 523.25, 0.14, "triangle", 0.09, 0.01);
  } else if (hitGrade === "miss") {
    playTone(160, 110, 0.16, "sawtooth", 0.08, 0.01);
  }
}

// ── Living City Ambient Soundscape: day = sea breeze + waves + gulls-ish air, night = city hum + crickets ──
interface AmbienceGraph {
  sources: AudioScheduledSourceNode[];
  master: GainNode;
  windGain: GainNode;
  waveGain: GainNode;
  humGain: GainNode;
  cricketGain: GainNode;
}
let ambience: AmbienceGraph | null = null;

export function isCityAmbienceActive(): boolean {
  return ambience !== null;
}

export function stopCityAmbience(): void {
  if (!ambience) return;
  const g = ambience;
  ambience = null;
  try {
    g.master.gain.cancelScheduledValues(0);
    g.master.gain.value = 0;
    g.sources.forEach((s) => s.stop());
    g.master.disconnect();
  } catch {
    // already stopped
  }
}

function makeNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const ch = buffer.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.997 * b0 + white * 0.029;
    b1 = 0.985 * b1 + white * 0.032;
    b2 = 0.95 * b2 + white * 0.048;
    const edge = Math.min(1, i / 4000, (len - 1 - i) / 4000);
    ch[i] = (b0 + b1 + b2 + white * 0.05) * 0.2 * edge;
  }
  return buffer;
}

/** Cross-fade between day (breeze + sea waves) and night (city hum + crickets). */
export function setCityAmbienceTime(isNight: boolean): void {
  const ctx = sharedCtx;
  if (!ambience || !ctx) return;
  const t = ctx.currentTime;
  ambience.windGain.gain.setTargetAtTime(isNight ? 0.03 : 0.12, t, 2.5);
  ambience.waveGain.gain.setTargetAtTime(isNight ? 0.07 : 0.16, t, 2.5);
  ambience.humGain.gain.setTargetAtTime(isNight ? 0.05 : 0.008, t, 2.5);
  ambience.cricketGain.gain.setTargetAtTime(isNight ? 0.018 : 0.0, t, 2.5);
}

export function startCityAmbience(isNight = false): boolean {
  const ctx = getCtx();
  if (!ctx) return false;
  stopCityAmbience();
  try {
    const buf = makeNoiseBuffer(ctx, 5);
    const sources: AudioScheduledSourceNode[] = [];
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);
    master.gain.linearRampToValueAtTime(0.9, ctx.currentTime + 1.2);
    master.connect(ctx.destination);

    const noise = (offset: number): AudioBufferSourceNode => {
      const s = ctx.createBufferSource();
      s.buffer = buf;
      s.loop = true;
      s.start(0, offset);
      sources.push(s);
      return s;
    };
    const lfo = (freq: number, depth: number, target: AudioParam): void => {
      const o = ctx.createOscillator();
      const d = ctx.createGain();
      o.frequency.value = freq;
      d.gain.value = depth;
      o.connect(d);
      d.connect(target);
      o.start();
      sources.push(o);
    };

    // Sea breeze: band-passed noise with slow gusting
    const windGain = ctx.createGain();
    windGain.gain.value = isNight ? 0.03 : 0.12;
    const windBp = ctx.createBiquadFilter();
    windBp.type = "bandpass";
    windBp.frequency.value = 520;
    windBp.Q.value = 0.45;
    noise(0.3).connect(windBp);
    windBp.connect(windGain);
    windGain.connect(master);
    lfo(0.07, 0.04, windGain.gain);

    // Sea waves: low-passed noise swelling every ~8 s
    const waveGain = ctx.createGain();
    waveGain.gain.value = isNight ? 0.07 : 0.16;
    const waveLp = ctx.createBiquadFilter();
    waveLp.type = "lowpass";
    waveLp.frequency.value = 340;
    noise(1.7).connect(waveLp);
    waveLp.connect(waveGain);
    waveGain.connect(master);
    lfo(0.125, 0.07, waveGain.gain);

    // City hum: soft low drone + very low noise bed (stronger at night)
    const humGain = ctx.createGain();
    humGain.gain.value = isNight ? 0.05 : 0.008;
    const humLp = ctx.createBiquadFilter();
    humLp.type = "lowpass";
    humLp.frequency.value = 170;
    noise(2.9).connect(humLp);
    humLp.connect(humGain);
    const d1 = ctx.createOscillator();
    d1.type = "sine";
    d1.frequency.value = 55;
    const d2 = ctx.createOscillator();
    d2.type = "sine";
    d2.frequency.value = 82.4;
    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.25;
    d1.connect(droneGain);
    d2.connect(droneGain);
    droneGain.connect(humGain);
    d1.start();
    d2.start();
    sources.push(d1, d2);
    humGain.connect(master);

    // Crickets (night only): high-passed noise chirping at ~5 Hz
    const cricketGain = ctx.createGain();
    cricketGain.gain.value = isNight ? 0.018 : 0;
    const cricketHp = ctx.createBiquadFilter();
    cricketHp.type = "bandpass";
    cricketHp.frequency.value = 4300;
    cricketHp.Q.value = 6;
    const chirp = ctx.createGain();
    chirp.gain.value = 0.5;
    noise(3.7).connect(cricketHp);
    cricketHp.connect(chirp);
    chirp.connect(cricketGain);
    cricketGain.connect(master);
    lfo(5.2, 0.5, chirp.gain);

    ambience = { sources, master, windGain, waveGain, humGain, cricketGain };
    return true;
  } catch {
    return false;
  }
}

export function toggleCityAmbience(isNight = false): boolean {
  if (isCityAmbienceActive()) {
    stopCityAmbience();
    return false;
  }
  return startCityAmbience(isNight);
}
