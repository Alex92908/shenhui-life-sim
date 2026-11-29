/* 声音
   - 背景音乐：client/public/music/shenhui-music 里的 7 首授权曲子（CC-BY / CC0），按场景循环
   - 雨天在曲子下面再叠一层合成雨声
   - 音效仍是合成的：点按、进账、地铁开关门「叮咚」、到站
   - 曲子播不出来时才退回合成旋律
   - 音乐人投稿的歌（Livehouse）用 <audio> 播放，和背景音乐互斥
   - sounds2（round-2 已接线）：真菜市场人声、真实雨声、地铁到站叮、失败提示、
     做饭/健身房/键盘/咖啡馆/医院/机场/睡觉 7 个场景音、国语 K 歌 2 首、轮渡汽笛。
     麻将音效仍缺——见 MAHJONG_SFX_FILE 占位符，别伪造文件。
   默认打开：浏览器要求用户先点一下才能出声，所以第一次点屏幕时才响；玩家可以用 🔇 关掉（记住选择）。 */

export type SoundScene = "day" | "night" | "rain" | "club" | "scenic" | "citypop" | "piano" | "off";
/** the player's music choice: "auto" follows the moment (day / night / rain / club / scenic), anything else is fixed */
export type MusicPick = "auto" | Exclude<SoundScene, "off">;
export const MUSIC_PICKS: { id: MusicPick; emoji: string; zh: string; en: string }[] = [
  { id: "auto", emoji: "✨", zh: "自动（跟着时间、天气、地点换）", en: "Auto (follows time, weather, place)" },
  { id: "day", emoji: "☀️", zh: "白天 · 轻快", en: "Daytime · bright" },
  { id: "night", emoji: "🌙", zh: "夜晚 · lo-fi", en: "Night · lo-fi" },
  { id: "citypop", emoji: "🌆", zh: "城市流行 · City Pop", en: "City pop" },
  { id: "piano", emoji: "🎹", zh: "钢琴 · 安静", en: "Piano · calm" },
  { id: "rain", emoji: "🌧️", zh: "雨天 · 雨声", en: "Rainy · with rain" },
  { id: "club", emoji: "🪩", zh: "夜店舞曲", en: "Club beat" },
  { id: "scenic", emoji: "🌅", zh: "观景 · 宽广", en: "Scenic · wide" },
];
/** CC-BY / CC0 lines for the seven bundled tracks. Shown in the music menu. */
export const MUSIC_CREDITS: { id: Exclude<MusicPick, "auto">; zh: string; en: string }[] = [
  { id: "day", zh: "「Monkeys Spinning Monkeys」Kevin MacLeod（incompetech.com），CC-BY 3.0", en: "\"Monkeys Spinning Monkeys\" — Kevin MacLeod (incompetech.com), CC-BY 3.0" },
  { id: "night", zh: "「2 Hour Delay」HoliznaCC0，CC0 1.0（公有领域）", en: "\"2 Hour Delay\" — HoliznaCC0, CC0 1.0 (public domain)" },
  { id: "citypop", zh: "「Acid Jazz Cafe Groove With Electric Piano」Alex Morgan，CC-BY 4.0", en: "\"Acid Jazz Cafe Groove With Electric Piano\" by Alex Morgan, CC-BY 4.0" },
  { id: "piano", zh: "「Impromptu in Quarter Comma Meantone」Kevin MacLeod（incompetech.com），CC-BY 3.0", en: "\"Impromptu in Quarter Comma Meantone\" — Kevin MacLeod (incompetech.com), CC-BY 3.0" },
  { id: "rain", zh: "「Infinite Peace」Kevin MacLeod，CC0 1.0（公有领域）", en: "\"Infinite Peace\" — Kevin MacLeod, CC0 1.0 (public domain)" },
  { id: "club", zh: "「Werq」Kevin MacLeod（incompetech.com），CC-BY 4.0", en: "\"Werq\" — Kevin MacLeod (incompetech.com), CC-BY 4.0" },
  { id: "scenic", zh: "「Horizon Flare」Alexander Nakarada，CC-BY 4.0", en: "\"Horizon Flare\" by Alexander Nakarada, CC-BY 4.0" },
];
/** Extra CC-BY tracks from shenhui-sounds. Shown in the credits list, not as their own menu rows. */
export const EXTRA_CREDITS: { id: string; zh: string; en: string }[] = [
  { id: "day2", zh: "「Happy Whistling Ukulele」Rafael Krux，CC-BY 4.0", en: "\"Happy Whistling Ukulele\" by Rafael Krux, CC-BY 4.0" },
  { id: "night2", zh: "「Still Life」HoliznaCC0，CC0 1.0（公有领域）", en: "\"Still Life (Lofi, Chill, Nostalgic)\" — HoliznaCC0, CC0 1.0 (public domain)" },
  { id: "piano2", zh: "「Lovely Piano Song」Rafael Krux，CC-BY 4.0", en: "\"Lovely Piano Song\" by Rafael Krux, CC-BY 4.0" },
  { id: "ambient", zh: "「River Meditation」Jason Shaw（Audionautix），CC-BY 3.0", en: "\"River Meditation\" by Jason Shaw (Audionautix), CC-BY 3.0" },
  { id: "morning", zh: "「Adding the Sun」Kevin MacLeod（incompetech.com），CC-BY 4.0", en: "\"Adding the Sun\" — Kevin MacLeod (incompetech.com), CC-BY 4.0" },
  { id: "sunset", zh: "「Martini Sunset」Kevin MacLeod（incompetech.com），CC-BY 4.0", en: "\"Martini Sunset\" — Kevin MacLeod (incompetech.com), CC-BY 4.0" },
  { id: "k1", zh: "K 歌「Explode」Kellee Maize，CC-BY 3.0（说唱）", en: "Karaoke \"Explode\" by Kellee Maize, CC-BY 3.0 (rap)" },
  { id: "k2", zh: "K 歌「One Cute Leash」Geoff Peters，CC-BY 3.0（讲狗的俏皮歌）", en: "Karaoke \"One Cute Leash\" by Geoff Peters, CC-BY 3.0 (a song about a dog)" },
  { id: "k3", zh: "K 歌「I Wanna Know」Josh Woodward，CC-BY 4.0", en: "Karaoke \"I Wanna Know\" by Josh Woodward, CC-BY 4.0" },
  { id: "k4", zh: "K 歌「Procrastinating in the Sun」Stefan Kartenberg ft. Thespinwires，CC-BY 3.0", en: "Karaoke \"Procrastinating_in_The_Sun\" by Stefan Kartenberg ft. Thespinwires, CC-BY 3.0" },
  { id: "k5", zh: "K 歌「Silent Grey」Amarent，CC-BY 4.0", en: "Karaoke \"Silent Grey\" by Amarent, CC-BY 4.0" },
  { id: "kcn1", zh: "K 歌「寂静的夜空」Adeline Yeo，CC-BY 4.0（AI 人声）", en: "Karaoke \"JiJingDeYeKong\" by Adeline Yeo, CC-BY 4.0 (AI vocals)" },
  { id: "kcn2", zh: "K 歌「梦中的你」Adeline Yeo，CC-BY 4.0（AI 人声）", en: "Karaoke \"Meng Zhong De Ni\" by Adeline Yeo, CC-BY 4.0 (AI vocals)" },
  { id: "metro-ding", zh: "地铁到站叮「Store Door Chime」Mike Koenig，CC-BY 3.0", en: "Metro arrival chime \"Store Door Chime\" by Mike Koenig, CC-BY 3.0" },
  { id: "ferry-horn", zh: "轮渡汽笛「FogHorn Barge」Daniel Simon，CC-BY 3.0", en: "Ferry horn \"FogHorn Barge\" by Daniel Simon, CC-BY 3.0" },
];
/** MAHJONG PLACEHOLDER (round-2): the mahjong sound is STILL MISSING —
    no mahjong.mp3 exists anywhere in the repo. Do NOT fake the file: this
    stays null until a real one is sourced (SFXMint CC0, free quota resets
    2026-11-12 AM PST — see sounds2-manifest.md). When it lands at
    client/public/music/shenhui-sounds2/sfx/scenes/mahjong.mp3, set this to
    "sfx/scenes/mahjong.mp3" and the sfx("mahjong") call below plays it.
    Until then the mahjong activity falls back to a soft synth knock. */
export const MAHJONG_SFX_FILE: string | null = null;
const PICK_KEY = "shhr-music";
let pick: MusicPick = (() => { try { const v = localStorage.getItem(PICK_KEY) as MusicPick | null; return v && MUSIC_PICKS.some((m) => m.id === v) ? v : "auto"; } catch { return "auto"; } })();
let wanted: SoundScene = "off";
export function musicPick(): MusicPick { return pick; }
export type Sfx = "click" | "coin" | "chime" | "arrive" | "fail" | "notify" | "door" | "horn" | "laugh" | "applause" | "cheer" | "mahjong";
/** where the player is standing, for the ambience bed under the music */
export type PlaceTone = "sea" | "mountain" | "park" | "market" | "mall" | "crowd" | "street" | "home" | "indoor" | "social";
/** a scene-matched ambient bed from sounds2 (cooking, gym, cafe, hospital,
    airport, office keyboard, sleep) — loops under the music while the
    player is in that scene. The ferry horn is a one-shot, not a bed:
    call playFerryHorn() when a ferry leaves instead. */
export type SceneSfxId = "cooking" | "gym" | "keyboard-office" | "cafe" | "hospital" | "airport" | "sleep";
export const SCENE_SFX_FILE: Record<SceneSfxId, string> = {
  cooking: "sfx/scenes/cooking.mp3",
  gym: "sfx/scenes/gym.mp3",
  "keyboard-office": "sfx/scenes/keyboard-office.mp3",
  cafe: "sfx/scenes/cafe.mp3",
  hospital: "sfx/scenes/hospital.mp3",
  airport: "sfx/scenes/airport.mp3",
  sleep: "sfx/scenes/sleep.mp3",
};
export type TravelTone = "still" | "walk" | "metro";

const KEY = "shhr-sound";
let soundEnabled = (() => {
  try { return localStorage.getItem(KEY) !== "0"; } catch { return true; }
})();
const BACKGROUND_KEY = "shhr-background-muted";
let backgroundMuted = (() => {
  try { return localStorage.getItem(BACKGROUND_KEY) === "1"; } catch { return false; }
})();
export function isBackgroundMuted(): boolean { return backgroundMuted; }
export function setBackgroundMuted(muted: boolean) {
  if (muted === backgroundMuted) return;
  backgroundMuted = muted;
  try { localStorage.setItem(BACKGROUND_KEY, muted ? "1" : "0"); } catch { /* storage unavailable */ }
  if (muted) thunderEl?.pause();
  restartScene();
}
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let musicBus: GainNode | null = null;
let scene: SoundScene = "off";
let timer: number | null = null;
let step = 0;
let rain: AudioBufferSourceNode | null = null;
let track: HTMLAudioElement | null = null;

export function soundWanted(): boolean { return soundEnabled; }
export function soundOn(): boolean { return !!ctx && ctx.state === "running" && soundWanted(); }

function ensure(): AudioContext | null {
  if (ctx) return ctx;
  const AC = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
    ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = soundEnabled ? 0.55 : 0; master.connect(ctx.destination);
  musicBus = ctx.createGain(); musicBus.gain.value = 0.32; musicBus.connect(master);
  return ctx;
}

/** call from a tap: turns sound on (and remembers it) or off */
export function setSound(on: boolean) {
  soundEnabled = on;
  try { localStorage.setItem(KEY, on ? "1" : "0"); } catch { /* storage unavailable */ }
  if (ctx && master) {
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setValueAtTime(on ? 0.55 : 0, ctx.currentTime);
  }
  if (on) {
    const c = ensure();
    if (!c) return;
    if (c.state === "running") restartScene();
    else void c.resume().then(() => { if (soundWanted()) restartScene(); });
  } else {
    silenceTrack();
    stopMusic();
    window.speechSynthesis?.cancel();
    void ctx?.suspend();
  }
}
/** a later tap (after reload) wakes a previously enabled sound */
export function wakeSound() { if (soundWanted()) { const c = ensure(); if (c && c.state !== "running") void c.resume().then(restartScene); } }

/* ---- music ---- */
const NOTE = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
// chord roots (MIDI) and qualities per scene: four-bar loops
const PROG: Record<Exclude<SoundScene, "off" | "club">, number[][]> = {
  citypop: [[65, 69, 72, 76], [64, 67, 71, 74], [62, 65, 69, 72], [67, 71, 74, 77]], // Fmaj7 Em7 Dm7 G7 — 80s city pop
  piano: [[60, 64, 67, 72], [55, 59, 62, 67], [57, 60, 64, 69], [53, 57, 60, 65]], // C G Am F — slow piano
  day: [[60, 64, 67, 71], [57, 60, 64, 67], [65, 69, 72, 76], [67, 71, 74, 77]], // Cmaj7 Am7 Fmaj7 G7
  night: [[57, 60, 64, 67], [53, 57, 60, 64], [55, 58, 62, 65], [52, 55, 59, 62]], // Am7 Fmaj7 Gm7 Em7 — lo-fi
  rain: [[50, 53, 57, 60], [55, 58, 62, 65], [48, 52, 55, 59], [53, 57, 60, 64]],
  scenic: [[62, 66, 69, 73], [59, 62, 66, 69], [55, 59, 62, 66], [57, 61, 64, 68]], // D major, wide and warm
};
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16];

function tone(freq: number, at: number, dur: number, type: OscillatorType, vol: number, dest: AudioNode, attack = 0.02) {
  if (!ctx) return;
  const o = ctx.createOscillator(); const g = ctx.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g); g.connect(dest);
  o.start(at); o.stop(at + dur + 0.05);
}
function noiseHit(at: number, dur: number, vol: number, hp: number) {
  if (!ctx || !musicBus) return;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate); const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = "highpass"; f.frequency.value = hp;
  const g = ctx.createGain(); g.gain.value = vol;
  src.connect(f); f.connect(g); g.connect(musicBus); src.start(at);
}
function kick(at: number) {
  if (!ctx || !musicBus) return;
  const o = ctx.createOscillator(); const g = ctx.createGain();
  o.frequency.setValueAtTime(140, at); o.frequency.exponentialRampToValueAtTime(42, at + 0.18);
  g.gain.setValueAtTime(0.9, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.32);
  o.connect(g); g.connect(musicBus); o.start(at); o.stop(at + 0.35);
}

/** one scheduler tick = one beat. Only used when the mp3 for this scene failed to play. */
function tick() {
  if (!ctx || !musicBus || scene === "off" || track || bedOn) return;
  const now = ctx.currentTime + 0.05;
  if (scene === "club") {
    const beat = 60 / 122;
    const bar = Math.floor(step / 4) % 4; const b = step % 4;
    kick(now);
    noiseHit(now + beat / 2, 0.05, 0.18, 7000); // off-beat hat
    if (b === 1 || b === 3) noiseHit(now, 0.12, 0.22, 1800); // clap
    const roots = [45, 41, 43, 40];
    tone(NOTE(roots[bar]!), now + beat / 2, beat * 0.45, "sawtooth", 0.06, musicBus, 0.005);
    if (b === 0) { for (const n of [0, 3, 7]) tone(NOTE(roots[bar]! + 24 + n), now, beat * 3.6, "triangle", 0.035, musicBus, 0.08); }
    step += 1;
    timer = window.setTimeout(tick, beat * 1000);
    return;
  }
  const prog = PROG[scene];
  const beat = scene === "night" ? 0.85 : scene === "rain" ? 1.0 : scene === "citypop" ? 0.5 : scene === "piano" ? 1.1 : 0.75;
  if (scene === "citypop") {
    // bouncing octave bass + offbeat hat under the chords
    const ch0 = prog[Math.floor(step / 4) % prog.length]![0]!;
    tone(NOTE(ch0 - 24), now, beat * 0.4, "triangle", 0.09, musicBus, 0.005);
    tone(NOTE(ch0 - 12), now + beat / 2, beat * 0.35, "triangle", 0.06, musicBus, 0.005);
    noiseHit(now + beat / 2, 0.04, 0.08, 8000);
    if (step % 2 === 1) noiseHit(now, 0.08, 0.1, 2000);
  }
  const chord = prog[Math.floor(step / 4) % prog.length]!;
  if (scene === "piano") {
    // arpeggiated chord, one note a beat, plus a soft bass on the bar
    if (step % 4 === 0) tone(NOTE(chord[0]! - 24), now, beat * 4, "sine", 0.06, musicBus, 0.02);
    const n = chord[step % 4]!;
    tone(NOTE(n), now, beat * 2.2, "triangle", 0.07, musicBus, 0.005);
    if (Math.random() < 0.35) tone(NOTE(n + 12), now + beat / 2, beat * 1.4, "sine", 0.035, musicBus, 0.005);
    step += 1;
    timer = window.setTimeout(tick, beat * 1000);
    return;
  }
  if (step % 4 === 0) for (const n of chord) tone(NOTE(n - 12), now, beat * 4.4, scene === "night" ? "triangle" : "sine", 0.05, musicBus, scene === "citypop" ? 0.05 : 0.4);
  // a soft melody note most beats, from the chord's pentatonic
  if (Math.random() < (scene === "night" ? 0.55 : 0.7)) {
    const n = chord[0]! + 12 + PENTA[Math.floor(Math.random() * PENTA.length)]!;
    tone(NOTE(n), now + (Math.random() < 0.3 ? beat / 2 : 0), beat * 1.6, scene === "night" ? "triangle" : "sine", 0.045, musicBus, 0.01);
  }
  if (scene === "night" && step % 2 === 0) noiseHit(now, 0.03, 0.05, 6000); // lo-fi crackle hat
  step += 1;
  timer = window.setTimeout(tick, beat * 1000);
}
function startRain() {
  if (!ctx || !musicBus || rain) return;
  const len = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate); const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  rain = ctx.createBufferSource(); rain.buffer = buf; rain.loop = true;
  const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 1400;
  const g = ctx.createGain(); g.gain.value = 0.28;
  rain.connect(f); f.connect(g); g.connect(musicBus); rain.start();
}
function stopSynth() {
  if (timer) { window.clearTimeout(timer); timer = null; }
  if (rain) { try { rain.stop(); } catch { /* already stopped */ } rain = null; }
}

/* ---- licensed beds in public/music/shenhui-music ----
   day.mp3 is written to loop. The other six fade out, so a second copy
   starts before the tail and the two gains cross. Rain noise stays underneath. */
const BED_FADE: Record<Exclude<SoundScene, "off">, number> = {
  day: 0, night: 2.2, citypop: 2.8, piano: 2.8, rain: 2.5, club: 7.3, scenic: 2.5,
};
interface Bed { el: HTMLAudioElement; gain: GainNode }
let beds: [Bed, Bed] | null = null;
let bedLead = 0;
let bedOn = false;
let bedGen = 0;
let bedWatch: number | null = null;
let bedFading = false;

function publicUrl(path: string): string {
  // Bun.build does not define import.meta.env (Vite-ism); in the browser it
  // is undefined, so an unguarded read throws at boot. Fall back to "./"
  // (relative to the document) — correct at root and under a subpath mount.
  const base = import.meta.env?.BASE_URL || "./";
  return `${base}${path.replace(/^\//, "")}`;
}
function musicUrl(id: Exclude<SoundScene, "off">): string {
  return publicUrl(`music/shenhui-music/${id}.mp3`);
}
function soundUrl(rel: string): string {
  return publicUrl(`music/shenhui-sounds/${rel}`);
}
/** second sound pack (sounds2, 2026-11-10): real market / metro / rain /
    scene recordings. Files live nested under music/shenhui-sounds2/. */
function sounds2Url(rel: string): string {
  return publicUrl(`music/shenhui-sounds2/${rel}`);
}

interface WorldAudio {
  minute: number;
  day: number;
  month: number;
  place: PlaceTone;
  travel: TravelTone;
  storm: boolean;
  karaoke: boolean;
  sceneSfx?: SceneSfxId;
  playerFootsteps?: boolean;
}
let world: WorldAudio = { minute: 12 * 60, day: 1, month: 11, place: "street", travel: "still", storm: false, karaoke: false };
let karaokeOn = false;
let currentBedUrl = "";
let currentCreditId = "";
let ambKey = "";

function bandOf(minute: number): "morning" | "day" | "sunset" | "night" {
  if (minute >= 5 * 60 && minute < 8 * 60 + 30) return "morning";
  if (minute >= 17 * 60 && minute < 19 * 60 + 30) return "sunset";
  if (minute >= 19 * 60 + 30 || minute < 5 * 60) return "night";
  return "day";
}
/** which file the current mood should play, including the second pack */
function resolveBed(sc: Exclude<SoundScene, "off">): { url: string; fade: number; credit: string } {
  const auto = pick === "auto";
  const alt = world.day % 2 === 1;
  const band = bandOf(world.minute);
  const extra = (file: string, credit: string, fade = 4) => ({ url: soundUrl(`music/${file}`), fade, credit });
  const first = (id: Exclude<SoundScene, "off">, credit: string) => ({ url: musicUrl(id), fade: BED_FADE[id], credit });
  if (sc === "day") {
    if (auto && band === "morning") return extra("bgm-morning.mp3", "morning");
    if (auto && band === "sunset") return extra("bgm-sunset.mp3", "sunset");
    if (auto && alt) return extra("bgm-day2.mp3", "day2");
    return first("day", "day");
  }
  if (sc === "night") return auto && alt ? extra("bgm-night2.mp3", "night2", 2.4) : first("night", "night");
  if (sc === "piano") return auto && alt ? extra("bgm-piano2.mp3", "piano2", 2.8) : first("piano", "piano");
  if (sc === "scenic") {
    if (auto && band === "sunset") return extra("bgm-sunset.mp3", "sunset");
    if (auto && band === "night") return extra("bgm-ambient2.mp3", "ambient");
    return first("scenic", "scenic");
  }
  if (sc === "rain") return first("rain", "rain");
  if (sc === "club") return first("club", "club");
  return first("citypop", "citypop");
}
export function nowPlayingCredit(): { zh: string; en: string } | null {
  if (karaokeOn) {
    return karaokeLang === "cn"
      ? { zh: "K 歌房：国语歌「寂静的夜空」「梦中的你」Adeline Yeo，CC-BY 4.0", en: "Karaoke room: Mandarin songs by Adeline Yeo, CC-BY 4.0" }
      : { zh: "K 歌房：英文歌（曲目署名在下面）", en: "Karaoke room: English songs (credits below)" };
  }
  const id = currentCreditId;
  const hit = MUSIC_CREDITS.find((c) => c.id === id) ?? EXTRA_CREDITS.find((c) => c.id === id);
  return hit ? { zh: hit.zh, en: hit.en } : null;
}
function rampGain(g: GainNode, to: number, dur: number) {
  if (!ctx) return;
  const now = ctx.currentTime;
  g.gain.cancelScheduledValues(now);
  g.gain.setValueAtTime(g.gain.value, now);
  g.gain.linearRampToValueAtTime(to, now + Math.max(0.05, dur));
}
function ensureBeds(): [Bed, Bed] | null {
  const c = ctx;
  if (!c || !musicBus) return null;
  if (beds) return beds;
  const mk = (): Bed => {
    const el = new Audio();
    el.preload = "auto";
    el.setAttribute("data-bgm", "1");
    el.style.display = "none";
    document.body.appendChild(el);
    const src = c.createMediaElementSource(el);
    const gain = c.createGain();
    gain.gain.value = 0;
    src.connect(gain); gain.connect(musicBus!);
    return { el, gain };
  };
  beds = [mk(), mk()];
  return beds;
}
function stopBed() {
  bedGen++;
  bedOn = false;
  bedFading = false;
  if (bedWatch) { window.clearInterval(bedWatch); bedWatch = null; }
  if (!beds) return;
  for (const b of beds) {
    b.el.pause();
    b.el.onended = null;
    if (ctx) { b.gain.gain.cancelScheduledValues(ctx.currentTime); b.gain.gain.setValueAtTime(0, ctx.currentTime); }
  }
}
function startBed(sc: Exclude<SoundScene, "off">) {
  const pair = ensureBeds();
  if (!pair || !ctx) return false;
  const gen = ++bedGen;
  const picked = resolveBed(sc);
  const fade = picked.fade;
  const url = picked.url;
  currentBedUrl = url;
  currentCreditId = picked.credit;
  bedLead = 0;
  bedFading = false;
  bedOn = true;
  if (bedWatch) { window.clearInterval(bedWatch); bedWatch = null; }
  for (const b of pair) {
    if (b.el.dataset.bed !== url) { b.el.dataset.bed = url; b.el.src = url; }
    b.el.loop = fade === 0;
    b.el.pause();
    b.gain.gain.cancelScheduledValues(ctx.currentTime);
    b.gain.gain.setValueAtTime(0, ctx.currentTime);
  }
  const lead = pair[0]!;
  lead.el.currentTime = 0;
  for (const b of pair) b.el.onended = () => {
    if (gen !== bedGen || bedFading || fade === 0 || b !== pair[bedLead]) return;
    b.el.currentTime = 0;
    void b.el.play().catch(() => { /* a missed crossfade just restarts this copy */ });
  };
  rampGain(lead.gain, 1, 0.4);
  void lead.el.play().then(() => {
    if (gen !== bedGen) return;
    if (fade <= 0) return;
    bedWatch = window.setInterval(() => {
      if (gen !== bedGen || bedFading || !ctx) return;
      const out = pair[bedLead]!;
      const inn = pair[1 - bedLead]!;
      const dur = out.el.duration;
      if (!Number.isFinite(dur) || dur < 8) return;
      const left = dur - out.el.currentTime;
      if (out.el.currentTime < 1 || left > fade) return;
      bedFading = true;
      inn.el.currentTime = 0;
      rampGain(inn.gain, 1, left);
      rampGain(out.gain, 0, left);
      const swap = window.setTimeout(() => {
        if (gen !== bedGen) return;
        out.el.pause();
        bedLead = 1 - bedLead;
        bedFading = false;
      }, left * 1000 + 80);
      void inn.el.play().catch(() => {
        window.clearTimeout(swap);
        out.el.loop = true;
        rampGain(out.gain, 1, 0.25);
        bedFading = false;
      });
    }, 250);
  }).catch(() => {
    if (gen !== bedGen) return;
    stopBed();
    step = 0;
    tick();
  });
  return true;
}
function stopMusic() {
  stopSynth();
  stopBed();
  pauseAmbience();
  stopThunder();
  if (karaokeEl) karaokeEl.pause();
}
function restartScene() {
  stopMusic();
  if (!soundOn() || backgroundMuted || scene === "off" || track) { pauseAmbience(); return; }
  step = 0;
  if (scene === "rain" && !karaokeOn) startRain();
  if (!karaokeOn && !startBed(scene)) tick();
  if (karaokeOn) { currentBedUrl = "karaoke"; currentCreditId = ""; ensureKaraokePlaying(); }
  applyAmbience();
  syncThunder();
}
/** the scene actually sounding right now ("off" when muted or before the first cue) */
export function musicScene(): SoundScene { return scene; }
/** which music fits right now: day / night / rain, or a scene (club, scenic moment) */
export function setScene(next: SoundScene) {
  wanted = next;
  const eff = next === "off" ? "off" : pick === "auto" ? next : pick;
  const url = eff === "off" ? "" : karaokeOn ? "karaoke" : resolveBed(eff).url;
  if (eff === scene && url === currentBedUrl) return;
  scene = eff;
  restartScene();
}
/** the player picked a music style (or "auto"): remembered, applied right away */
export function setMusicPick(p: MusicPick) {
  pick = p;
  try { localStorage.setItem(PICK_KEY, p); } catch { /* storage unavailable */ }
  const w = wanted; scene = "off"; setScene(w);
}

/* ---- ambience, thunder, karaoke (shenhui-sounds) ---- */
interface AmbBed { el: HTMLAudioElement; gain: GainNode }
let ambBeds: AmbBed[] = [];
let ambBus: GainNode | null = null;
let karaokeEl: HTMLAudioElement | null = null;
let karaokeGain: GainNode | null = null;
let karaokeIdx = 0;
const KARAOKE = ["karaoke-1.mp3", "karaoke-2.mp3", "karaoke-3.mp3", "karaoke-4.mp3", "karaoke-5.mp3"];
/** sounds2 Mandarin karaoke (Adeline Yeo, CC-BY 4.0, AI vocals) */
const KARAOKE_CN = ["karaoke-cn-1.mp3", "karaoke-cn-2.mp3"];
let karaokeLang: "en" | "cn" = "en";
function karaokeList(): { url: (f: string) => string; files: string[] } {
  return karaokeLang === "cn"
    ? { url: (f: string) => sounds2Url(`music/karaoke-cn/${f}`), files: KARAOKE_CN }
    : { url: (f: string) => soundUrl(`music/karaoke/${f}`), files: KARAOKE };
}
/** switch the karaoke room between the English pack and the Mandarin pack (sounds2) */
export function setKaraokeLang(lang: "en" | "cn") {
  if (karaokeLang === lang) return;
  karaokeLang = lang;
  karaokeIdx = 0;
  if (karaokeOn && karaokeEl) {
    const { url, files } = karaokeList();
    karaokeEl.src = url(files[0]!);
    karaokeEl.currentTime = 0;
    void karaokeEl.play().catch(() => {});
  }
}
export function karaokeLangNow(): "en" | "cn" { return karaokeLang; }
let thunderTimer: number | null = null;
let thunderEl: HTMLAudioElement | null = null;

function ambiencePlan(): { url: string; gain: number }[] {
  if (track) return [];
  const { place, travel, minute, month } = world;
  const band = bandOf(minute);
  const summer = month >= 5 && month <= 9;
  const outdoor = place === "sea" || place === "mountain" || place === "park" || place === "street";
  const one = (rel: string, gain: number) => [{ url: soundUrl(rel), gain }];
  const one2 = (rel: string, gain: number) => [{ url: sounds2Url(rel), gain }];
  if (travel === "metro") return one("sfx/city/metro-ambience.mp3", 0.9);
  if (karaokeOn) return one("sfx/voices/crowd-murmur.mp3", 0.32);
  // scene-matched bed from sounds2 (cooking / gym / cafe / hospital /
  // airport / office / sleep) — beats the generic place bed when set
  if (world.sceneSfx) return one2(SCENE_SFX_FILE[world.sceneSfx], 0.4);
  // real rain (sounds2) instead of the old synth wind when it storms
  if (world.storm) return one2("sfx/nature/rain-real.mp3", 0.5);
  // World2 supplies actual footfalls from the character controller. Its
  // street ambience has no continuous vehicle loop.
  if (place === "street") {
    const beds = world.playerFootsteps ? [] : [{ url: soundUrl("sfx/city/traffic-ambience.mp3"), gain: 0.26 }];
    if (band === "night") beds.push({ url: soundUrl("sfx/nature/crickets-night.mp3"), gain: 0.22 });
    else beds.push({ url: soundUrl("sfx/nature/birds-morning.mp3"), gain: 0.14 });
    if (travel === "walk" && !world.playerFootsteps) beds.push({ url: soundUrl("sfx/city/footsteps.mp3"), gain: 0.42 });
    return beds;
  }
  if (travel === "walk" && !world.playerFootsteps) {
    // ROUND-10 street mode: walking a real street you hear BOTH the
    // traffic hum and your own footsteps (two beds, not one or the
    // other); same for a crowd — murmur under the footsteps.
    if (place === "crowd" || place === "social") return [{ url: soundUrl("sfx/voices/crowd-murmur.mp3"), gain: 0.3 }, { url: soundUrl("sfx/city/footsteps.mp3"), gain: 0.38 }];
    return one("sfx/city/footsteps.mp3", 0.42);
  }
  if (place === "sea") return [{ url: soundUrl("sfx/nature/ocean-waves.mp3"), gain: 0.62 }, { url: soundUrl("sfx/nature/seagulls.mp3"), gain: 0.34 }];
  // real wet-market voices (sounds2) — the old file was a supermarket
  if (place === "market") return one2("sfx/market/market-wet.mp3", 0.45);
  if (place === "mall") return one("sfx/city/crowd-street.mp3", 0.36);
  if (place === "crowd" || place === "social") return one("sfx/voices/crowd-murmur.mp3", 0.34);
  if (place === "home" || place === "indoor") return [];
  if (outdoor && band === "night") return one("sfx/nature/crickets-night.mp3", 0.42);
  if (outdoor && band === "morning") return one("sfx/nature/birds-morning.mp3", 0.4);
  if ((place === "park" || place === "mountain") && summer) return one("sfx/nature/cicadas.mp3", 0.36);
  if (place === "mountain") return one("sfx/nature/wind.mp3", 0.3);
  if (place === "park") return one("sfx/nature/birds-morning.mp3", 0.3);
  return [];
}
function pauseAmbience() {
  for (const b of ambBeds) {
    b.el.pause();
    if (ctx) b.gain.gain.setValueAtTime(0, ctx.currentTime);
  }
  ambKey = "";
}
function applyAmbience() {
  if (!ctx || !master || !soundOn() || backgroundMuted || track) { pauseAmbience(); return; }
  if (!ambBus) { ambBus = ctx.createGain(); ambBus.gain.value = 0.22; ambBus.connect(master); }
  if (musicBus) rampGain(musicBus, world.travel === "metro" && !karaokeOn ? 0.16 : 0.32, 0.45);
  const plan = ambiencePlan();
  const key = plan.map((p) => `${p.url}@${p.gain}`).join("|");
  const playing = plan.length > 0 && plan.every((_, i) => ambBeds[i] && !ambBeds[i]!.el.paused);
  if (key === ambKey && playing) return;
  ambKey = key;
  while (ambBeds.length < Math.max(plan.length, 1)) {
    const el = new Audio();
    el.preload = "auto";
    el.loop = true;
    el.setAttribute("data-amb", "1");
    const src = ctx.createMediaElementSource(el);
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(gain); gain.connect(ambBus);
    ambBeds.push({ el, gain });
  }
  ambBeds.forEach((b, i) => {
    const p = plan[i];
    if (!p) { b.el.pause(); b.gain.gain.setValueAtTime(0, ctx!.currentTime); return; }
    if (b.el.dataset.src !== p.url) { b.el.dataset.src = p.url; b.el.src = p.url; b.el.currentTime = 0; }
    b.el.loop = true;
    rampGain(b.gain, p.gain, 0.7);
    if (b.el.paused) void b.el.play().catch(() => {});
  });
}
function stopThunder() {
  if (thunderTimer) { window.clearInterval(thunderTimer); thunderTimer = null; }
}
function syncThunder() {
  const on = soundOn() && !backgroundMuted && world.storm && !track && !karaokeOn;
  if (!on) { stopThunder(); return; }
  if (thunderTimer) return;
  const boom = () => {
    if (!soundOn() || backgroundMuted || !world.storm || !ctx || !master) return;
    if (!thunderEl) {
      thunderEl = new Audio();
      thunderEl.setAttribute("data-thunder", "1");
      const src = ctx.createMediaElementSource(thunderEl);
      const g = ctx.createGain(); g.gain.value = 0.5; src.connect(g); g.connect(master);
    }
    thunderEl.src = soundUrl(Math.random() < 0.28 ? "sfx/nature/thunder-close.mp3" : "sfx/nature/thunder-distant.mp3");
    thunderEl.currentTime = 0;
    void thunderEl.play().catch(() => {});
  };
  thunderTimer = window.setInterval(boom, 24000);
  window.setTimeout(boom, 1600);
}
function ensureKaraokePlaying() {
  if (!ctx || !musicBus || !karaokeOn || backgroundMuted) return;
  if (!karaokeEl) {
    karaokeEl = new Audio();
    karaokeEl.preload = "auto";
    karaokeEl.setAttribute("data-karaoke", "1");
    const src = ctx.createMediaElementSource(karaokeEl);
    karaokeGain = ctx.createGain();
    karaokeGain.gain.value = 0;
    src.connect(karaokeGain); karaokeGain.connect(musicBus);
    karaokeEl.addEventListener("ended", () => {
      if (!karaokeOn) return;
      sfx("applause");
      const { url, files } = karaokeList();
      karaokeIdx = (karaokeIdx + 1) % files.length;
      const el = karaokeEl;
      if (!el) return;
      el.src = url(files[karaokeIdx]!);
      el.currentTime = 0;
      if (karaokeGain) rampGain(karaokeGain, 1, 0.35);
      void el.play().catch(() => {});
    });
  }
  if (!karaokeEl.paused && karaokeEl.src.includes("/karaoke-")) return;
  const { url, files } = karaokeList();
  karaokeEl.src = url(files[karaokeIdx % files.length]!);
  karaokeEl.currentTime = 0;
  if (karaokeGain) rampGain(karaokeGain, 1, 0.4);
  void karaokeEl.play().catch(() => {});
}
function stopKaraoke() {
  karaokeOn = false;
  if (!karaokeEl) return;
  karaokeEl.pause();
  if (karaokeGain && ctx) karaokeGain.gain.setValueAtTime(0, ctx.currentTime);
}
export function setWorld(next: WorldAudio & { scene: SoundScene }) {
  const { scene: nextScene, ...audio } = next;
  world = audio;
  if (!next.karaoke && karaokeOn) stopKaraoke();
  karaokeOn = next.karaoke;
  setScene(nextScene);
  if (karaokeOn) ensureKaraokePlaying();
  applyAmbience();
  syncThunder();
}

/** change just the scene bed (cooking / gym / cafe …) without a full setWorld */
export function setSceneSfx(id: SceneSfxId | null) {
  world = { ...world, sceneSfx: id ?? undefined };
  applyAmbience();
}

/** one ferry-horn blast (sounds2, CC-BY 3.0) — call when a ferry leaves, not a loop */
let ferryEl: HTMLAudioElement | null = null;
export function playFerryHorn() {
  if (!soundOn() || !ctx || !master) return;
  if (!ferryEl) {
    ferryEl = new Audio();
    ferryEl.setAttribute("data-ferry", "1");
    const src = ctx.createMediaElementSource(ferryEl);
    const g = ctx.createGain();
    g.gain.value = 0.5;
    src.connect(g);
    g.connect(master);
  }
  ferryEl.src = sounds2Url("sfx/scenes/ferry-horn.mp3");
  ferryEl.currentTime = 0;
  void ferryEl.play().catch(() => {});
}

/* ---- effects ---- */
const SFX_FILE: Partial<Record<Sfx, string>> = {
  click: "sfx/ui/click.mp3",
  coin: "sfx/ui/coin.mp3",
  arrive: "sfx/ui/success.mp3",
  notify: "sfx/ui/notification.mp3",
  door: "sfx/ui/door.mp3",
  horn: "sfx/city/car-horn.mp3",
  laugh: "sfx/voices/laughter.mp3",
  applause: "sfx/voices/applause.mp3",
  cheer: "sfx/voices/cheering.mp3",
};
/** sounds2 one-shots: fail + the metro arrival ding (real recordings) */
const SFX2_FILE: Partial<Record<Sfx, string>> = {
  fail: "sfx/ui/fail.mp3",
  chime: "sfx/transit/metro-ding.mp3",
};
let sfxPool: HTMLAudioElement[] = [];
let sfxCursor = 0;
let lastSfxAt = 0;
function playSfxFile(name: Sfx): boolean {
  const rel1 = SFX_FILE[name];
  const rel2 = !rel1 ? SFX2_FILE[name] : undefined;
  const mahjong = name === "mahjong" && MAHJONG_SFX_FILE ? MAHJONG_SFX_FILE : undefined;
  const url = rel1 ? soundUrl(rel1) : rel2 ? sounds2Url(rel2) : mahjong ? sounds2Url(mahjong) : null;
  if (!url || !ctx || !master) return false;
  if (name === "click" && performance.now() - lastSfxAt < 40) return true;
  if (name === "click") lastSfxAt = performance.now();
  if (sfxPool.length === 0) {
    for (let i = 0; i < 4; i++) {
      const el = new Audio();
      el.preload = "auto";
      el.setAttribute("data-sfx", "1");
      const src = ctx.createMediaElementSource(el);
      const g = ctx.createGain();
      g.gain.value = name === "cheer" || name === "applause" ? 0.55 : 0.85;
      src.connect(g); g.connect(master);
      sfxPool.push(el);
    }
  }
  const el = sfxPool[sfxCursor++ % sfxPool.length]!;
  el.src = url;
  el.currentTime = 0;
  void el.play().catch(() => {});
  return true;
}
export function sfx(name: Sfx) {
  if (!soundOn() || !ctx || !master) return;
  if (playSfxFile(name)) return;
  const t = ctx.currentTime + 0.01;
  if (name === "click") tone(1250, t, 0.06, "sine", 0.08, master, 0.003);
  else if (name === "coin") { tone(NOTE(88), t, 0.12, "square", 0.05, master, 0.003); tone(NOTE(93), t + 0.08, 0.32, "square", 0.05, master, 0.003); }
  else if (name === "chime") { tone(NOTE(76), t, 0.6, "sine", 0.18, master, 0.005); tone(NOTE(72), t + 0.32, 0.9, "sine", 0.18, master, 0.005); } // synth fallback — the real metro-ding.mp3 (sounds2) plays via SFX2_FILE when it loads
  else if (name === "arrive") { for (const [i, n] of [72, 76, 79, 84].entries()) tone(NOTE(n), t + i * 0.09, 0.35, "triangle", 0.09, master, 0.005); }
  else if (name === "fail") { tone(NOTE(55), t, 0.25, "sawtooth", 0.05, master, 0.005); tone(NOTE(52), t + 0.16, 0.35, "sawtooth", 0.05, master, 0.005); }
  else if (name === "horn") {
    tone(395, t, 0.27, "triangle", 0.13, master, 0.015);
    tone(494, t + 0.012, 0.25, "triangle", 0.085, master, 0.02);
  }
  else if (name === "mahjong") { tone(NOTE(72), t, 0.08, "square", 0.06, master, 0.003); tone(NOTE(72), t + 0.11, 0.08, "square", 0.05, master, 0.003); } // synth knock — MAHJONG_SFX_FILE is still null, see the placeholder above
}

export function playCombatSfx(kind: "pistol" | "smg" | "shotgun" | "melee" | "hit" | "reload" | "hurt" | "wasted") {
  if (!soundOn() || !ctx || !master) return;
  const t = ctx.currentTime + 0.005;
  if (kind === "pistol" || kind === "smg" || kind === "shotgun") {
    const dur = kind === "shotgun" ? 0.24 : kind === "pistol" ? 0.14 : 0.09;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, kind === "shotgun" ? 1.8 : 2.6);
      ch[i] = (Math.random() * 2 - 1) * env;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = kind === "shotgun" ? 680 : kind === "pistol" ? 1150 : 1450;
    filter.Q.value = 0.8;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(kind === "shotgun" ? 0.42 : kind === "pistol" ? 0.28 : 0.20, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter).connect(gain).connect(master);
    src.start(t);
    tone(kind === "shotgun" ? 95 : 150, t, 0.09, "sawtooth", kind === "shotgun" ? 0.22 : 0.12, master, 0.002);
  } else if (kind === "melee") {
    tone(260, t, 0.07, "triangle", 0.11, master, 0.004);
    tone(140, t + 0.03, 0.08, "sine", 0.09, master, 0.004);
  } else if (kind === "hit") {
    tone(120, t, 0.09, "sawtooth", 0.16, master, 0.002);
    tone(78, t + 0.02, 0.12, "triangle", 0.15, master, 0.003);
  } else if (kind === "reload") {
    tone(880, t, 0.04, "square", 0.06, master, 0.002);
    tone(1120, t + 0.14, 0.05, "square", 0.07, master, 0.002);
  } else if (kind === "hurt") {
    tone(160, t, 0.16, "sawtooth", 0.16, master, 0.005);
    tone(95, t + 0.06, 0.22, "sine", 0.14, master, 0.005);
  } else if (kind === "wasted") {
    tone(110, t, 0.9, "sawtooth", 0.15, master, 0.02);
    tone(73, t + 0.25, 1.3, "sine", 0.18, master, 0.04);
  }
}

/* ---- a real song (Livehouse): plays instead of the synth, from a given second ---- */
export function playTrack(url: string, offsetSec: number, onEnd?: () => void) {
  stopTrack();
  if (!soundOn()) return;
  stopMusic();
  track = new Audio(url);
  track.volume = 0.7;
  track.addEventListener("loadedmetadata", () => { if (track && offsetSec < track.duration) track.currentTime = offsetSec; });
  track.addEventListener("ended", () => { track = null; onEnd?.(); restartScene(); });
  void track.play().catch(() => { track = null; restartScene(); });
}
function silenceTrack() {
  if (!track) return;
  track.pause();
  track.src = "";
  track = null;
}
export function stopTrack() {
  if (!track) return;
  silenceTrack();
  restartScene();
}
export function trackPlaying(): boolean { return !!track && !track.paused; }

export function playVehicleImpact(severity: number) {
  if (!soundOn() || !ctx || !master) return;
  const now = ctx.currentTime;
  const strength = Math.min(1, severity / 7);
  tone(66 - 19 * strength, now, 0.19 + strength * 0.1, "triangle", 0.22 * strength, master, 0.004);
  noiseHit(now + 0.012, 0.09 + strength * 0.09, 0.11 * strength, 280 + strength * 550);
}

let footstepNoiseBuf: AudioBuffer | undefined;
let footstepIndex = 0;

/**
 * Clean, natural sneaker-on-pavement procedural footstep (heel thud + subtle sole scuff).
 * Replaces abrupt 0.18s gated slices of a noisy street MP3 recording that sounded choppy/hissy.
 */
export function playPlayerFootstep(running: boolean) {
  if (!ctx || !master || !soundOn()) return;
  const now = ctx.currentTime;
  const side = footstepIndex++ % 2; // subtle left/right foot pitch & timbre alternation
  const jitter = (Math.random() - 0.5) * 0.06;

  // 1. Soft heel-strike weight thud (warm low-end body, zero harsh click)
  const osc = ctx.createOscillator();
  const thudGain = ctx.createGain();
  osc.type = "triangle";
  const fStart = (running ? 112 : 96) * (side === 0 ? 1.0 : 0.94) * (1 + jitter);
  osc.frequency.setValueAtTime(fStart, now);
  osc.frequency.exponentialRampToValueAtTime(42, now + 0.055);
  const thudVol = running ? 0.115 : 0.075;
  thudGain.gain.setValueAtTime(0.0001, now);
  thudGain.gain.linearRampToValueAtTime(thudVol, now + 0.006);
  thudGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.068);
  osc.connect(thudGain).connect(master);
  osc.onended = () => { osc.disconnect(); thudGain.disconnect(); };
  osc.start(now);
  osc.stop(now + 0.072);

  // 2. Crisp rubber-sole-on-granite scuff (band-pass filtered short noise burst)
  if (!footstepNoiseBuf) {
    const len = Math.floor(ctx.sampleRate * 0.09);
    footstepNoiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = footstepNoiseBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      // Gentle pink-ish filtered noise for natural shoe-sole texture
      const white = Math.random() * 2 - 1;
      last = (last + 0.28 * white) / 1.28;
      data[i] = last * 1.8;
    }
  }
  const src = ctx.createBufferSource();
  src.buffer = footstepNoiseBuf;
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.setValueAtTime((running ? 1050 : 820) * (side === 0 ? 1.04 : 0.96) * (1 + jitter), now);
  bp.Q.setValueAtTime(1.35, now);
  const scuffGain = ctx.createGain();
  const scuffVol = running ? 0.095 : 0.058;
  scuffGain.gain.setValueAtTime(0.0001, now);
  scuffGain.gain.linearRampToValueAtTime(scuffVol, now + 0.01);
  scuffGain.gain.exponentialRampToValueAtTime(0.0001, now + (running ? 0.075 : 0.065));
  src.connect(bp).connect(scuffGain).connect(master);
  src.onended = () => { src.disconnect(); bp.disconnect(); scuffGain.disconnect(); };
  src.start(now, 0, 0.085);
}

type TransportSound = "car" | "motorcycle" | "electric" | "bicycle" | "helicopter" | "plane" | "rail" | "boat";

/** One reusable voice for each transport source, on the application's mute bus. */
export function createTransportAudio() {
  let voice: { kind: TransportSound; engine: OscillatorNode; harmonic: OscillatorNode; filter: BiquadFilterNode; gain: GainNode } | null = null;
  let nextUpdate = 0;
  let nextClick = 0;
  const dispose = () => {
    if (!voice) return;
    voice.engine.stop();
    voice.harmonic.stop();
    voice.gain.disconnect();
    voice = null;
  };
  return {
    update(kind: TransportSound | null, speedKmh: number, volume = 1) {
      if (!ctx || !master || !soundOn() || kind === null || volume < 0.002) {
        dispose();
        return;
      }
      const now = ctx.currentTime;
      if (kind === "bicycle") {
        dispose();
        if (speedKmh < 1 || now < nextClick) return;
        nextClick = now + Math.max(0.06, 0.25 - speedKmh / 125);
        noiseHit(now, 0.019, 0.032 * volume, 2400);
        return;
      }
      if (voice?.kind !== kind) {
        dispose();
        const engine = ctx.createOscillator();
        engine.type = kind === "electric" || kind === "plane" ? "sine" : "triangle";
        const harmonic = ctx.createOscillator();
        harmonic.type = kind === "car" || kind === "motorcycle" || kind === "rail" ? "sawtooth" : "triangle";
        const filter = ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.Q.value = 0.36;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        engine.connect(filter);
        harmonic.connect(filter);
        filter.connect(gain);
        gain.connect(master);
        engine.start();
        harmonic.start();
        voice = { kind, engine, harmonic, filter, gain };
        nextUpdate = 0;
      }
      if (now < nextUpdate) return;
      nextUpdate = now + 0.045;
      const speed = Math.min(160, Math.max(0, speedKmh));
      const base = kind === "motorcycle" ? 48 + speed * 1.7
        : kind === "electric" ? 82 + speed * 3.1
        : kind === "helicopter" ? 23 + speed * 0.065
        : kind === "plane" ? 67 + speed * 0.16
        : kind === "boat" ? 29 + speed * 0.55
        : kind === "rail" ? 35 + speed * 1.05
        : 33 + speed * 1.15;
      voice.engine.frequency.setTargetAtTime(base, now, 0.08);
      voice.harmonic.frequency.setTargetAtTime(base * (kind === "helicopter" ? 2.03 : 2.01), now, 0.08);
      voice.filter.frequency.setTargetAtTime(kind === "electric" ? 310 + speed * 7 : 165 + speed * 5, now, 0.1);
      const electric = kind === "electric";
      const idle = electric ? 0 : kind === "car" || kind === "motorcycle" ? 0.14 : 0.38;
      const load = idle + (1 - idle) * Math.min(1, speed / 72);
      voice.gain.gain.setTargetAtTime(volume * (electric ? 0.033 : 0.065) * load, now, 0.16);
    },
    dispose,
  };
}
