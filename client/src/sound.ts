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
  const base = import.meta.env.BASE_URL || "./";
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
  const mk = (isStandby: boolean): Bed => {
    const el = new Audio();
    el.preload = isStandby ? "none" : "auto";
    el.setAttribute("data-bgm", "1");
    el.style.display = "none";
    document.body.appendChild(el);
    const src = c.createMediaElementSource(el);
    const gain = c.createGain();
    gain.gain.value = 0;
    src.connect(gain); gain.connect(musicBus!);
    return { el, gain };
  };
  beds = [mk(false), mk(true)];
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
  for (let i = 0; i < pair.length; i++) {
    const b = pair[i]!;
    if (i === 0 && b.el.dataset.bed !== url) { b.el.dataset.bed = url; b.el.src = url; }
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
      if (inn.el.dataset.bed !== url) { inn.el.dataset.bed = url; inn.el.src = url; }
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

export type CombatSfxKind =
  | "pistol"
  | "smg"
  | "akm"
  | "shotgun"
  | "sniper"
  | "minigun"
  | "explosion"
  | "melee"
  | "blade"
  | "cqc_grapple"
  | "hit"
  | "hit_flesh"
  | "hit_metal"
  | "hit_glass"
  | "hit_concrete"
  | "ricochet"
  | "reload"
  | "hurt"
  | "wasted";

function shapedNoiseBurst(
  at: number,
  dur: number,
  vol: number,
  filterType: BiquadFilterType,
  freq: number,
  q: number,
  decayPow = 2.4,
) {
  if (!ctx || !master) return;
  const len = Math.max(64, Math.floor(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const ch = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    const env = Math.pow(1 - i / len, decayPow);
    ch[i] = (Math.random() * 2 - 1) * env;
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.setValueAtTime(freq, at);
  filter.Q.setValueAtTime(q, at);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(Math.max(0.001, vol), at);
  gain.gain.exponentialRampToValueAtTime(0.0008, at + dur);
  src.connect(filter).connect(gain).connect(master);
  src.start(at);
}

function sweepTone(
  fStart: number,
  fEnd: number,
  at: number,
  dur: number,
  type: OscillatorType,
  vol: number,
) {
  if (!ctx || !master) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(Math.max(20, fStart), at);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), at + dur);
  g.gain.setValueAtTime(Math.max(0.001, vol), at);
  g.gain.exponentialRampToValueAtTime(0.0008, at + dur);
  o.connect(g).connect(master);
  o.start(at);
  o.stop(at + dur + 0.03);
}

export function playCombatSfx(kind: CombatSfxKind) {
  if (!soundOn() || !ctx || !master) return;
  const t = ctx.currentTime + 0.004;

  if (
    kind === "pistol" ||
    kind === "smg" ||
    kind === "akm" ||
    kind === "shotgun" ||
    kind === "sniper" ||
    kind === "minigun"
  ) {
    const isHeavy = kind === "shotgun" || kind === "sniper";
    const isAkm = kind === "akm";
    const isFast = kind === "smg" || kind === "minigun";
    // 1. Sub-bass chest punch (chamber pressure wave)
    sweepTone(
      kind === "sniper" ? 185 : kind === "shotgun" ? 150 : isAkm ? 170 : 195,
      kind === "sniper" ? 36 : kind === "shotgun" ? 38 : 48,
      t,
      isHeavy ? 0.14 : isAkm ? 0.10 : 0.075,
      "triangle",
      kind === "sniper" ? 0.36 : kind === "shotgun" ? 0.34 : isAkm ? 0.28 : 0.20,
    );
    // 2. Supersonic muzzle blast + transient crack
    shapedNoiseBurst(
      t,
      kind === "sniper" ? 0.30 : kind === "shotgun" ? 0.26 : isAkm ? 0.16 : isFast ? 0.095 : 0.13,
      kind === "sniper" ? 0.48 : kind === "shotgun" ? 0.44 : isAkm ? 0.36 : isFast ? 0.22 : 0.30,
      "bandpass",
      kind === "sniper" ? 920 : kind === "shotgun" ? 740 : isAkm ? 1180 : isFast ? 1580 : 1320,
      0.75,
      isHeavy ? 1.7 : 2.3,
    );
    shapedNoiseBurst(t, 0.032, isHeavy ? 0.30 : 0.22, "highpass", 2600, 0.9, 3.2);
    // 3. Metallic bolt-carrier / slide / pump action click
    tone(isAkm ? 1820 : 2150, t + 0.028, 0.026, "square", 0.045, master, 0.001);
    if (kind === "shotgun") {
      // M870 walnut pump rack "chuk-chak"
      shapedNoiseBurst(t + 0.25, 0.055, 0.11, "bandpass", 1950, 1.8, 2.0);
      shapedNoiseBurst(t + 0.34, 0.055, 0.13, "bandpass", 2350, 2.0, 2.0);
    } else if (kind === "sniper") {
      // AWM bolt-action throw
      tone(1680, t + 0.34, 0.04, "triangle", 0.06, master, 0.002);
      shapedNoiseBurst(t + 0.36, 0.07, 0.11, "bandpass", 2100, 2.2, 2.1);
      shapedNoiseBurst(t + 0.52, 0.06, 0.12, "bandpass", 2480, 2.4, 2.1);
    }
    // 4. GBA Urban Skyscraper Canyon Slapback Echo (115ms & 240ms street reflections!)
    if (kind !== "minigun" || Math.random() < 0.35) {
      const echoVol = kind === "sniper" ? 0.17 : kind === "shotgun" ? 0.14 : isAkm ? 0.11 : 0.075;
      shapedNoiseBurst(t + 0.115, 0.22, echoVol, "lowpass", 920, 0.7, 1.9);
      shapedNoiseBurst(t + 0.245, 0.28, echoVol * 0.55, "lowpass", 640, 0.6, 1.7);
    }
    // 5. Brass shell casing bouncing on asphalt ("ting-ting")
    if (kind !== "minigun" && kind !== "shotgun") {
      const dropDelay = 0.37 + Math.random() * 0.07;
      const pingF = kind === "sniper" || isAkm ? 4650 : 5420;
      tone(pingF, t + dropDelay, 0.045, "sine", 0.032, master, 0.001);
      tone(pingF * 1.27, t + dropDelay + 0.085, 0.038, "sine", 0.020, master, 0.001);
    }
  } else if (kind === "explosion") {
    // Deep seismic sub-boom + fiery mid roar + falling masonry rumble tail
    sweepTone(125, 24, t, 0.62, "sine", 0.50);
    sweepTone(92, 28, t + 0.02, 0.48, "sawtooth", 0.28);
    shapedNoiseBurst(t, 0.75, 0.52, "lowpass", 540, 0.85, 1.35);
    shapedNoiseBurst(t + 0.04, 0.36, 0.32, "bandpass", 1250, 0.7, 2.0);
    shapedNoiseBurst(t + 0.28, 0.65, 0.20, "lowpass", 380, 0.6, 1.5);
  } else if (kind === "blade") {
    // Crisp steel air-whoosh + metallic ring
    shapedNoiseBurst(t, 0.085, 0.16, "bandpass", 3200, 1.4, 2.2);
    sweepTone(1850, 760, t, 0.075, "triangle", 0.07);
  } else if (kind === "melee") {
    shapedNoiseBurst(t, 0.075, 0.14, "bandpass", 920, 1.1, 2.4);
    sweepTone(240, 95, t, 0.08, "triangle", 0.13);
  } else if (kind === "cqc_grapple") {
    // Clothing grab + shoulder impact + metallic cuff ratchet click
    shapedNoiseBurst(t, 0.11, 0.20, "bandpass", 780, 1.0, 2.0);
    sweepTone(145, 62, t + 0.015, 0.13, "triangle", 0.22);
    tone(2640, t + 0.09, 0.028, "square", 0.05, master, 0.001);
  } else if (kind === "hit" || kind === "hit_flesh") {
    // Visceral wet body/flesh impact thud
    sweepTone(148, 54, t, 0.095, "triangle", 0.24);
    shapedNoiseBurst(t, 0.07, 0.18, "lowpass", 980, 1.1, 2.6);
  } else if (kind === "hit_metal") {
    // Hollow automotive steel sheet-metal punch + spark ping
    sweepTone(420, 165, t, 0.11, "triangle", 0.20);
    tone(1290, t, 0.09, "sine", 0.10, master, 0.001);
    shapedNoiseBurst(t, 0.06, 0.18, "bandpass", 2850, 1.8, 2.8);
  } else if (kind === "hit_glass") {
    // Tempered windshield / curtain-wall glass shatter cascade
    shapedNoiseBurst(t, 0.22, 0.26, "highpass", 3400, 1.2, 1.7);
    for (let i = 0; i < 4; i++) {
      tone(3200 + Math.random() * 2900, t + i * 0.032, 0.055, "sine", 0.055, master, 0.001);
    }
  } else if (kind === "hit_concrete" || kind === "ricochet") {
    // Gritty concrete spall + supersonic ricochet whine!
    shapedNoiseBurst(t, 0.09, 0.20, "bandpass", 1750, 1.1, 2.4);
    if (kind === "ricochet" || Math.random() < 0.45) {
      sweepTone(2650 + Math.random() * 600, 820, t + 0.015, 0.16, "sine", 0.075);
    }
  } else if (kind === "reload") {
    // Mag release click -> mag insertion thud -> bolt rack clack
    tone(940, t, 0.035, "square", 0.06, master, 0.001);
    shapedNoiseBurst(t + 0.34, 0.055, 0.11, "bandpass", 1250, 1.6, 2.2);
    tone(1480, t + 0.72, 0.04, "square", 0.075, master, 0.001);
    shapedNoiseBurst(t + 0.74, 0.05, 0.12, "bandpass", 2450, 1.9, 2.2);
  } else if (kind === "hurt") {
    sweepTone(185, 82, t, 0.19, "sawtooth", 0.19);
    shapedNoiseBurst(t, 0.11, 0.15, "lowpass", 820, 1.0, 2.2);
  } else if (kind === "wasted") {
    sweepTone(115, 44, t, 0.95, "sawtooth", 0.18);
    tone(73, t + 0.22, 1.35, "sine", 0.20, master, 0.04);
  }
}

/* ---- Dynamic Tactical Combat Tension Score (声乐: Delta Force / GTA 6 Dark Pulse) ---- */
let combatTensionLevel = 0;
let combatPulseTimer: number | null = null;
let combatPulseStep = 0;

function combatPulseTick() {
  if (!ctx || !master || !soundOn() || backgroundMuted || combatTensionLevel < 0.10) {
    combatPulseTimer = null;
    if (ctx && musicBus) {
      musicBus.gain.setTargetAtTime(0.32, ctx.currentTime, 0.45);
    }
    return;
  }
  const now = ctx.currentTime + 0.02;
  const lv = Math.min(1, combatTensionLevel);
  // Duck cheerful street BGM smoothly so combat tension owns the low-mid pocket
  if (musicBus) {
    musicBus.gain.setTargetAtTime(0.32 * (1 - lv * 0.76), now, 0.28);
  }
  // 128 BPM 8th-note tactical dark bass pulse (D1 -> F1 -> C1 -> C#1)
  const roots = [36.71, 36.71, 43.65, 36.71, 32.70, 32.70, 34.65, 41.20];
  const f = roots[combatPulseStep % roots.length]!;
  const sub = ctx.createOscillator();
  const saw = ctx.createOscillator();
  const lp = ctx.createBiquadFilter();
  const g = ctx.createGain();
  sub.type = "sine";
  sub.frequency.setValueAtTime(f, now);
  saw.type = "sawtooth";
  saw.frequency.setValueAtTime(f * 2, now);
  lp.type = "lowpass";
  lp.frequency.setValueAtTime(210 + lv * 340, now);
  lp.Q.setValueAtTime(2.4, now);
  const accent = combatPulseStep % 4 === 0 ? 1.25 : combatPulseStep % 2 === 0 ? 0.92 : 0.68;
  const vol = 0.085 * lv * accent;
  g.gain.setValueAtTime(0.0008, now);
  g.gain.exponentialRampToValueAtTime(Math.max(0.002, vol), now + 0.014);
  g.gain.exponentialRampToValueAtTime(0.0008, now + 0.21);
  sub.connect(lp);
  saw.connect(lp);
  lp.connect(g).connect(master);
  sub.start(now);
  saw.start(now);
  sub.stop(now + 0.23);
  saw.stop(now + 0.23);

  // Tense metallic hi-hat / industrial rim tick on high-intensity gunfights (lv > 0.45)
  if (lv > 0.45 && combatPulseStep % 2 === 1) {
    shapedNoiseBurst(now, 0.038, 0.036 * lv, "highpass", 4800, 1.2, 3.0);
  }
  if (lv > 0.72 && combatPulseStep % 8 === 4) {
    // Deep cinematic braam swell on 3★+ / active shootout
    sweepTone(f * 4, f * 3.85, now, 0.42, "sawtooth", 0.038 * lv);
  }
  combatPulseStep++;
  combatPulseTimer = window.setTimeout(combatPulseTick, 234);
}

export function setCombatTension(intensity: number) {
  const clamped = Math.max(0, Math.min(1, intensity));
  combatTensionLevel = clamped;
  if (clamped >= 0.12 && combatPulseTimer === null && soundOn() && !backgroundMuted) {
    combatPulseTick();
  } else if (clamped < 0.08 && ctx && musicBus) {
    musicBus.gain.setTargetAtTime(0.32, ctx.currentTime, 0.5);
  }
}

/* ---- Continuous Doppler Police Siren (追逐: Wail / Yelp / Cruiser Airhorn) ---- */
let sirenNodes: {
  osc: OscillatorNode;
  sub: OscillatorNode;
  filter: BiquadFilterNode;
  gain: GainNode;
} | null = null;
let sirenPhase = 0;
let lastSirenTickAt = 0;

export function updatePoliceSirenAudio(
  distM: number | null,
  mode: "off" | "wail" | "yelp" | "airhorn",
) {
  if (!ctx || !master || !soundOn() || mode === "off" || distM === null || distM > 145) {
    if (sirenNodes && ctx) {
      sirenNodes.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
    }
    return;
  }
  const now = ctx.currentTime;
  if (!sirenNodes) {
    const osc = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    sub.type = "triangle";
    filter.type = "bandpass";
    filter.frequency.value = 1150;
    filter.Q.value = 1.6;
    gain.gain.value = 0;
    osc.connect(filter);
    sub.connect(filter);
    filter.connect(gain).connect(master);
    osc.start();
    sub.start();
    sirenNodes = { osc, sub, filter, gain };
    lastSirenTickAt = now;
  }
  const dt = Math.min(0.1, Math.max(0.005, now - lastSirenTickAt));
  lastSirenTickAt = now;
  const atten = 1 / (1 + Math.max(0, distM) / 22);
  if (mode === "airhorn") {
    sirenNodes.osc.frequency.setTargetAtTime(315, now, 0.02);
    sirenNodes.sub.frequency.setTargetAtTime(398, now, 0.02);
    sirenNodes.filter.frequency.setTargetAtTime(680, now, 0.03);
    sirenNodes.gain.gain.setTargetAtTime(0.11 * atten, now, 0.03);
    return;
  }
  // Authentic HK 999 / Mainland 110 electronic siren sweep: slow Wail (>22m) vs urgent rapid Yelp (<=22m)
  const rate = mode === "yelp" ? 19.5 : 2.35;
  sirenPhase = (sirenPhase + dt * rate) % (Math.PI * 2);
  const wave = 0.5 + 0.5 * Math.sin(sirenPhase);
  const freq = 640 + wave * 690;
  sirenNodes.osc.frequency.setTargetAtTime(freq, now, 0.025);
  sirenNodes.sub.frequency.setTargetAtTime(freq * 0.5, now, 0.025);
  sirenNodes.filter.frequency.setTargetAtTime(900 + wave * 620, now, 0.03);
  sirenNodes.gain.gain.setTargetAtTime(0.072 * atten, now, 0.05);
}

/* ---- Human Vocalizations & Regional Police Radio/Bullhorn (人声: 粤语 / 普通话) ---- */
export type HumanVoiceKind =
  | "civilian_scream"
  | "npc_pain"
  | "npc_taunt"
  | "police_radio"
  | "police_bullhorn";

const lastVoiceAtByKind: Record<HumanVoiceKind, number> = {
  civilian_scream: 0,
  npc_pain: 0,
  npc_taunt: 0,
  police_radio: 0,
  police_bullhorn: 0,
};

const HK_SCREAM_LINES = [
  "救命啊！有人开枪啊！",
  "唔好开枪啊！快啲走啊！",
  "打九九九报警啊！痴线㗎！",
  "蹲低啊！前面驳火啊！",
] as const;

const MAINLAND_SCREAM_LINES = [
  "救命啊！有人当街开枪！",
  "快跑啊！赶紧躲起来！",
  "快打110报警！前面动枪了！",
  "趴下别动！太危险了！",
] as const;

const HK_TAUNT_LINES = [
  "够胆咪走！同你死过！",
  "敢郁我？睇我点收拾你！",
] as const;

const MAINLAND_TAUNT_LINES = [
  "敢在这动手？看招！",
  "找死是吧？别跑！",
] as const;

const HK_POLICE_RADIO_LINES = [
  "EU冲锋队呼叫总部，疑犯持械拒捕，各单位搵掩体火力还击！",
  "西九龙总区注意，疑犯极度危险，批准使用武力压制！",
  "飞虎队已到场，封锁街口掩体推进！",
] as const;

const MAINLAND_POLICE_RADIO_LINES = [
  "110指挥中心注意，嫌犯持械开火，各特警小组依托警车掩体还击！",
  "各巡逻车组呈战术夹角封控，注意避弹遮蔽！",
  "特警突击组就位，实施交叉火力压制！",
] as const;

const HK_BULLHORN_LINES = [
  "香港警察！前面疑犯听住，你已经被包围，即刻放低武器投降！",
  "警察警告！唔好再反抗，即刻双手抱头蹲低！",
] as const;

const MAINLAND_BULLHORN_LINES = [
  "前面嫌犯听着！你已被公安特警包围，立刻放下武器放弃抵抗！",
  "警方严正警告！立即停止拒捕行为，双手抱头蹲下！",
] as const;

function playVocalFormantBurst(kind: HumanVoiceKind) {
  if (!ctx || !master || !soundOn()) return;
  const t = ctx.currentTime + 0.005;
  if (kind === "police_radio" || kind === "police_bullhorn") {
    // Authentic Motorola Astro P25 digital PTT squelch chirp ("kshh-bweep!")
    shapedNoiseBurst(t, 0.045, 0.09, "bandpass", 2200, 2.2, 1.5);
    tone(1820, t + 0.04, 0.032, "sine", 0.055, master, 0.001);
    tone(2240, t + 0.075, 0.038, "sine", 0.06, master, 0.001);
    return;
  }
  // Two-formant glottal vocal tract burst (instant zero-latency human pain grunt or startle gasp!)
  const female = kind === "civilian_scream" ? Math.random() < 0.65 : Math.random() < 0.32;
  const f0Start = kind === "civilian_scream"
    ? (female ? 540 + Math.random() * 140 : 285 + Math.random() * 75)
    : (female ? 310 + Math.random() * 60 : 158 + Math.random() * 42);
  const f0End = kind === "civilian_scream" ? f0Start * 0.82 : f0Start * 0.64;
  const dur = kind === "civilian_scream" ? 0.34 : 0.19;

  const glottal = ctx.createOscillator();
  glottal.type = "sawtooth";
  glottal.frequency.setValueAtTime(f0Start, t);
  glottal.frequency.exponentialRampToValueAtTime(Math.max(65, f0End), t + dur);

  // Vowel /a/ ("啊!" / "呃!") vocal tract resonances F1 (~750 Hz) + F2 (~1320 Hz)
  const f1 = ctx.createBiquadFilter();
  f1.type = "bandpass";
  f1.frequency.setValueAtTime(female ? 860 : 710, t);
  f1.Q.setValueAtTime(4.2, t);

  const f2 = ctx.createBiquadFilter();
  f2.type = "bandpass";
  f2.frequency.setValueAtTime(female ? 1560 : 1240, t);
  f2.Q.setValueAtTime(5.0, t);

  const vGain = ctx.createGain();
  const peak = kind === "civilian_scream" ? 0.14 : 0.13;
  vGain.gain.setValueAtTime(0.001, t);
  vGain.gain.exponentialRampToValueAtTime(peak, t + 0.022);
  vGain.gain.exponentialRampToValueAtTime(0.0008, t + dur);

  glottal.connect(f1);
  glottal.connect(f2);
  f1.connect(vGain);
  f2.connect(vGain);
  vGain.connect(master);
  glottal.start(t);
  glottal.stop(t + dur + 0.03);
  // Breathy aspiration noise through F1
  shapedNoiseBurst(t, dur * 0.75, 0.05, "bandpass", female ? 1450 : 1080, 2.4, 2.0);
}

export function playHumanVoiceCue(
  kind: HumanVoiceKind,
  region: "hk" | "mo" | "mainland" = "mainland",
  customLine?: string,
) {
  if (!soundWanted()) return;
  const nowMs = performance.now();
  const minGap =
    kind === "npc_pain" ? 260
    : kind === "civilian_scream" ? 2400
    : kind === "npc_taunt" ? 2800
    : kind === "police_radio" ? 4200
    : 5200;
  if (nowMs - lastVoiceAtByKind[kind] < minGap) return;
  lastVoiceAtByKind[kind] = nowMs;

  // Always fire instant zero-latency WebAudio formant gasp/grunt or Motorola PTT squelch
  playVocalFormantBurst(kind);
  if (kind === "npc_pain") return;

  // Layer real Cantonese (zh-HK) / Mandarin (zh-CN) spoken callout when speechSynthesis is free!
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const synth = window.speechSynthesis;
  if (!synth || synth.speaking || synth.pending) return;

  const isCantonese = region === "hk" || region === "mo";
  const pool =
    kind === "civilian_scream" ? (isCantonese ? HK_SCREAM_LINES : MAINLAND_SCREAM_LINES)
    : kind === "npc_taunt" ? (isCantonese ? HK_TAUNT_LINES : MAINLAND_TAUNT_LINES)
    : kind === "police_radio" ? (isCantonese ? HK_POLICE_RADIO_LINES : MAINLAND_POLICE_RADIO_LINES)
    : (isCantonese ? HK_BULLHORN_LINES : MAINLAND_BULLHORN_LINES);
  const text = customLine ?? pool[Math.floor(Math.random() * pool.length)]!;
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = isCantonese ? "zh-HK" : "zh-CN";
    u.rate = kind === "civilian_scream" ? 1.32 : kind === "police_radio" ? 1.24 : 1.16;
    u.pitch = kind === "civilian_scream" ? 1.28 : kind === "police_bullhorn" ? 0.88 : 0.96;
    u.volume = kind === "police_bullhorn" ? 0.85 : 0.72;
    synth.speak(u);
  } catch {
    // Ignore browser TTS restrictions cleanly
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

// Precompute a small set of broadband heel, sole and toe contacts. Vary the
// samples independently of the distance-based stride clock.
const soleSounds: AudioBuffer[] = [];
let footstepIndex = 0;
export function playPlayerFootstep(running: boolean) {
  if (!ctx || !master || !soundOn()) return;
  const index = (running ? 4 : 0) + footstepIndex++ % 4;
  let sample = soleSounds[index];
  if (!sample || sample.sampleRate !== ctx.sampleRate) {
    const rate = ctx.sampleRate;
    sample = ctx.createBuffer(1, Math.ceil(rate*.24), rate);
    const data = sample.getChannelData(0);
    const roll = (running ? .035 : .066) + Math.random()*.014;
    let low=0, mid=0, prior=0;
    for (let i=0; i<data.length; i++) {
      const t=i/rate, u=Math.max(0,t-roll);
      const noise=Math.random()*2-1;
      low += (noise-low)*(1-Math.exp(-1050/rate));
      mid += (noise-mid)*(1-Math.exp(-6700/rate));
      const heel=(1-Math.exp(-t*950))*Math.exp(-t*46);
      const sole=(1-Math.exp(-u*240))*Math.exp(-u*32);
      data[i]=(low*2.3+(mid-low)*.35)*(heel+.58*sole)+(noise-prior)*.044*sole;
      prior=noise;
    }
    soleSounds[index]=sample;
  }
  const src=ctx.createBufferSource(), gain=ctx.createGain();
  src.buffer=sample;
  src.playbackRate.value=.94+Math.random()*.12;
  gain.gain.value=(running ? .32 : .21)*(.88+Math.random()*.22);
  src.connect(gain).connect(master);
  src.onended=()=>{src.disconnect(); gain.disconnect();};
  src.start();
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
