/**
 * Real Physical-Modeling & Multi-Timbre Web Audio Synthesizer for the
 * Bay Area Life 2.0 Music Festival (`beach_concert`).
 *
 * Supports authentic, velocity-sensitive real-time performance across:
 * - Piano / Rhodes Electric Piano / Warm Synth (chromatic full-range + sustain)
 * - 6-String Acoustic / Clean Electric / Overdrive Guitar (Karplus-Strong plucked strings + strum)
 * - 4-String Electric Bass (Fingerstyle & Slap/Pop transients)
 * - 9-Piece Acoustic Drum Kit (Kick, Snare, Closed/Open Hi-Hat, 3 Toms, Crash, Ride)
 */

export type PianoTimbre = "grand" | "rhodes" | "synth";
export type GuitarTimbre = "acoustic" | "clean_electric" | "overdrive";
export type BassStyle = "finger" | "slap";
export type DrumPiece =
  | "kick"
  | "snare"
  | "hihat_closed"
  | "hihat_open"
  | "tom_high"
  | "tom_mid"
  | "tom_floor"
  | "crash"
  | "ride";

let sharedCtx: AudioContext | null = null;
let masterBus: DynamicsCompressorNode | null = null;
let reverbSend: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;

function getAudio(): { ctx: AudioContext; out: AudioNode; verb: AudioNode; noise: AudioBuffer } | null {
  if (typeof window === "undefined") return null;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (!sharedCtx) {
    sharedCtx = new AC();
    masterBus = sharedCtx.createDynamicsCompressor();
    masterBus.threshold.value = -14;
    masterBus.knee.value = 18;
    masterBus.ratio.value = 4;
    masterBus.attack.value = 0.004;
    masterBus.release.value = 0.18;
    masterBus.connect(sharedCtx.destination);

    // Subtle concert stage ambience delay/reverb send
    reverbSend = sharedCtx.createGain();
    reverbSend.gain.value = 0.22;
    const delayL = sharedCtx.createDelay(0.5);
    const delayR = sharedCtx.createDelay(0.5);
    delayL.delayTime.value = 0.068;
    delayR.delayTime.value = 0.112;
    const fb = sharedCtx.createGain();
    fb.gain.value = 0.26;
    const damp = sharedCtx.createBiquadFilter();
    damp.type = "lowpass";
    damp.frequency.value = 2600;
    reverbSend.connect(delayL);
    reverbSend.connect(delayR);
    delayL.connect(damp);
    delayR.connect(damp);
    damp.connect(fb);
    fb.connect(delayL);
    damp.connect(masterBus);

    // Reusable 1.5s white noise buffer for drum snares/cymbals & string pick transients
    const len = Math.floor(sharedCtx.sampleRate * 1.5);
    noiseBuf = sharedCtx.createBuffer(1, len, sharedCtx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }
  if (sharedCtx.state === "suspended") void sharedCtx.resume();
  return { ctx: sharedCtx, out: masterBus!, verb: reverbSend!, noise: noiseBuf! };
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Play a chromatic piano / Rhodes / synth key with hammer attack, overtones & sustain. */
export function playPianoNote(
  midi: number,
  timbre: PianoTimbre = "grand",
  velocity = 0.85,
  sustain = false,
): void {
  const audio = getAudio();
  if (!audio) return;
  const { ctx, out, verb } = audio;
  const now = ctx.currentTime;
  const freq = midiToFreq(midi);
  const decay = sustain ? 2.4 : 1.15;

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, now);
  env.gain.linearRampToValueAtTime(0.28 * velocity, now + (timbre === "synth" ? 0.025 : 0.006));
  env.gain.exponentialRampToValueAtTime(0.0008, now + decay);

  const lpf = ctx.createBiquadFilter();
  lpf.type = "lowpass";
  lpf.frequency.setValueAtTime(timbre === "grand" ? Math.min(9000, freq * 7.5) : timbre === "rhodes" ? 3200 : 4800, now);
  lpf.frequency.exponentialRampToValueAtTime(Math.max(500, freq * 2.1), now + decay * 0.7);
  lpf.connect(env);
  env.connect(out);
  env.connect(verb);

  if (timbre === "grand") {
    // Fundamental + 2nd + 3rd harmonic string partials + brief hammer percussive click
    const harmonics: Array<[number, OscillatorType, number]> = [
      [1, "triangle", 0.72],
      [2, "sine", 0.28],
      [3, "sine", 0.12],
      [1.0015, "sawtooth", 0.09],
    ];
    for (const [mult, type, gainVal] of harmonics) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq * mult, now);
      g.gain.value = gainVal;
      osc.connect(g);
      g.connect(lpf);
      osc.start(now);
      osc.stop(now + decay + 0.05);
    }
  } else if (timbre === "rhodes") {
    // Classic tine FM bell + warm fundamental
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    carrier.type = "sine";
    carrier.frequency.setValueAtTime(freq, now);
    mod.type = "sine";
    mod.frequency.setValueAtTime(freq * 7, now);
    modGain.gain.setValueAtTime(freq * 1.15 * velocity, now);
    modGain.gain.exponentialRampToValueAtTime(0.01, now + 0.18);
    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(lpf);
    carrier.start(now);
    mod.start(now);
    carrier.stop(now + decay + 0.05);
    mod.stop(now + 0.25);
  } else {
    // Warm detuned dual-saw stereo synth pad
    for (const det of [-8, 8]) {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(freq, now);
      osc.detune.value = det;
      osc.connect(lpf);
      osc.start(now);
      osc.stop(now + decay + 0.05);
    }
  }
}

/** Karplus-Strong physical plucked-string synthesis for realistic acoustic/electric guitar! */
export function playGuitarString(
  midi: number,
  timbre: GuitarTimbre = "acoustic",
  velocity = 0.85,
  delaySec = 0,
): void {
  const audio = getAudio();
  if (!audio) return;
  const { ctx, out, verb } = audio;
  const sr = ctx.sampleRate;
  const freq = midiToFreq(midi);
  const duration = timbre === "overdrive" ? 1.85 : 1.55;
  const totalSamples = Math.floor(sr * duration);
  const period = Math.max(8, Math.round(sr / freq));

  const buf = ctx.createBuffer(1, totalSamples, sr);
  const ch = buf.getChannelData(0);
  // Seed initial pluck excitation (band-shaped burst along 1 string period)
  let seed = 0;
  for (let i = 0; i < period; i++) {
    const raw = (Math.random() * 2 - 1) * velocity;
    seed = seed * 0.42 + raw * 0.58;
    ch[i] = seed;
  }
  // Karplus-Strong low-pass feedback loop (simulates real string vibration + wooden body damping)
  const decayFactor = timbre === "acoustic" ? 0.9952 : timbre === "clean_electric" ? 0.9968 : 0.9978;
  for (let i = period; i < totalSamples; i++) {
    ch[i] = decayFactor * 0.5 * (ch[i - period]! + ch[i - period + 1]!);
  }

  const src = ctx.createBufferSource();
  src.buffer = buf;

  const bodyFilter = ctx.createBiquadFilter();
  bodyFilter.type = timbre === "acoustic" ? "peaking" : "lowpass";
  if (timbre === "acoustic") {
    bodyFilter.frequency.value = 210;
    bodyFilter.Q.value = 1.4;
    bodyFilter.gain.value = 4.5;
  } else {
    bodyFilter.frequency.value = timbre === "overdrive" ? 3600 : 4800;
  }

  const gain = ctx.createGain();
  gain.gain.value = timbre === "overdrive" ? 0.34 : 0.48;

  if (timbre === "overdrive") {
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i * 2) / 256 - 1;
      curve[i] = Math.tanh(x * 5.2);
    }
    shaper.curve = curve;
    src.connect(shaper);
    shaper.connect(bodyFilter);
  } else {
    src.connect(bodyFilter);
  }
  bodyFilter.connect(gain);
  gain.connect(out);
  gain.connect(verb);
  src.start(ctx.currentTime + delaySec);
}

/** Strum a multi-string guitar chord realistically with staggered string timing. */
export function strumGuitarChord(
  midis: readonly number[],
  direction: "down" | "up" | "arpeggio" = "down",
  timbre: GuitarTimbre = "acoustic",
): void {
  const ordered = direction === "up" ? [...midis].reverse() : [...midis];
  const stepSec = direction === "arpeggio" ? 0.095 : 0.018;
  ordered.forEach((m, idx) => {
    playGuitarString(m, timbre, direction === "up" ? 0.72 : 0.86, idx * stepSec);
  });
}

/** Deep plucked electric bass with fingerstyle warmth or bright slap-pop transient. */
export function playBassNote(midi: number, style: BassStyle = "finger", velocity = 0.9): void {
  const audio = getAudio();
  if (!audio) return;
  const { ctx, out } = audio;
  const now = ctx.currentTime;
  const freq = midiToFreq(midi);
  const decay = style === "slap" ? 0.75 : 1.05;

  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  osc1.type = "triangle";
  osc2.type = "sawtooth";
  osc1.frequency.setValueAtTime(freq, now);
  osc2.frequency.setValueAtTime(freq * 2, now);

  const lpf = ctx.createBiquadFilter();
  lpf.type = "lowpass";
  lpf.frequency.setValueAtTime(style === "slap" ? 2800 : 760, now);
  lpf.frequency.exponentialRampToValueAtTime(style === "slap" ? 420 : 220, now + 0.28);
  lpf.Q.value = style === "slap" ? 4.2 : 1.2;

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, now);
  env.gain.linearRampToValueAtTime(0.46 * velocity, now + 0.005);
  env.gain.exponentialRampToValueAtTime(0.001, now + decay);

  const g2 = ctx.createGain();
  g2.gain.value = style === "slap" ? 0.45 : 0.16;

  osc1.connect(lpf);
  osc2.connect(g2);
  g2.connect(lpf);
  lpf.connect(env);
  env.connect(out);

  osc1.start(now);
  osc2.start(now);
  osc1.stop(now + decay + 0.04);
  osc2.stop(now + decay + 0.04);
}

/** 9-piece realistic synthesized acoustic drum kit. */
export function playDrumPiece(piece: DrumPiece, velocity = 0.9): void {
  const audio = getAudio();
  if (!audio) return;
  const { ctx, out, verb, noise } = audio;
  const now = ctx.currentTime;

  if (piece === "kick") {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(148, now);
    osc.frequency.exponentialRampToValueAtTime(46, now + 0.11);
    env.gain.setValueAtTime(0.68 * velocity, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    osc.connect(env);
    env.connect(out);
    osc.start(now);
    osc.stop(now + 0.38);
    return;
  }

  if (piece === "snare") {
    // Snare wire noise burst
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const bpf = ctx.createBiquadFilter();
    bpf.type = "bandpass";
    bpf.frequency.value = 1850;
    bpf.Q.value = 0.9;
    const nEnv = ctx.createGain();
    nEnv.gain.setValueAtTime(0.46 * velocity, now);
    nEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    src.connect(bpf);
    bpf.connect(nEnv);
    nEnv.connect(out);
    nEnv.connect(verb);
    src.start(now);
    src.stop(now + 0.24);
    // Drum shell body
    const body = ctx.createOscillator();
    const bEnv = ctx.createGain();
    body.type = "triangle";
    body.frequency.setValueAtTime(210, now);
    body.frequency.exponentialRampToValueAtTime(125, now + 0.08);
    bEnv.gain.setValueAtTime(0.36 * velocity, now);
    bEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    body.connect(bEnv);
    bEnv.connect(out);
    body.start(now);
    body.stop(now + 0.16);
    return;
  }

  if (piece === "tom_high" || piece === "tom_mid" || piece === "tom_floor") {
    const startHz = piece === "tom_high" ? 215 : piece === "tom_mid" ? 155 : 108;
    const endHz = startHz * 0.56;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(startHz, now);
    osc.frequency.exponentialRampToValueAtTime(endHz, now + 0.18);
    env.gain.setValueAtTime(0.52 * velocity, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(env);
    env.connect(out);
    env.connect(verb);
    osc.start(now);
    osc.stop(now + 0.4);
    return;
  }

  // Hi-hats, Crash & Ride (metallic high-passed noise + shimmer)
  const decay = piece === "hihat_closed" ? 0.065 : piece === "hihat_open" ? 0.34 : piece === "ride" ? 0.65 : 1.15;
  const hpHz = piece === "hihat_closed" || piece === "hihat_open" ? 7200 : piece === "ride" ? 5600 : 4200;
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const hpf = ctx.createBiquadFilter();
  hpf.type = "highpass";
  hpf.frequency.value = hpHz;
  const env = ctx.createGain();
  env.gain.setValueAtTime((piece === "crash" ? 0.34 : 0.26) * velocity, now);
  env.gain.exponentialRampToValueAtTime(0.0008, now + decay);
  src.connect(hpf);
  hpf.connect(env);
  env.connect(out);
  env.connect(verb);
  src.start(now);
  src.stop(now + decay + 0.05);
}
