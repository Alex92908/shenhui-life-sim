/**
 * Full-song multi-instrument Web Audio engine for the Bay Area Life 2.0
 * Beach Bonfire Music Festival (`beach_concert`).
 *
 * Synthesizes warm acoustic guitar strums/arpeggios, bassline, campfire cajón/shaker,
 * and expressive lead melodies across complete multi-section songs (~45–65s each)
 * with synchronized lyrics and beat callbacks for 3D guitarist strumming IK.
 */

export type SongGenreStyle = "rock" | "folk" | "pop" | "ballad" | "minor_folk" | "funk";

export interface ConcertSongMeta {
  id: string;
  title: string;
  artistStyle: string;
  bpm: number;
  durationSec: number;
  tag: string;
  /** Real bundled royalty-free audio file (CC BY 4.0) */
  audioUrl?: string;
  /** License / attribution label */
  license?: string;
  isCustom?: boolean;
}

interface SongBar {
  /** Chord MIDI notes (low to high, 4–6 notes) */
  chord: number[];
  /** Bass root MIDI note */
  bass: number;
  /** 8 eighth-note melody steps per 4/4 bar (null = rest, -1 = hold previous) */
  melody: Array<number | null>;
  /** Strum pattern across 8 eighth notes: "D" down, "U" up, "A" arpeggio, "" rest */
  strum: string;
  /** Live lyric subtitle displayed during this bar */
  lyric: string;
}

interface SongScore extends ConcertSongMeta {
  style: SongGenreStyle;
  bars: SongBar[];
}

// Helper chord voicings (warm open acoustic guitar voicings)
const C_CHORDS = {
  C: [48, 52, 55, 60, 64],
  G: [43, 47, 50, 55, 59, 67],
  Am: [45, 52, 57, 60, 64],
  Em: [40, 47, 52, 55, 59, 64],
  F: [41, 48, 53, 57, 60],
  Dm: [50, 57, 62, 65],
  D: [50, 57, 62, 66],
  Bm: [47, 54, 59, 62, 66],
  A: [45, 52, 57, 61, 64],
  E: [40, 47, 52, 56, 59, 64],
  Fsm: [42, 49, 54, 57, 61],
  Csm: [49, 56, 61, 64, 68],
  Bb: [46, 53, 58, 62, 65],
  Gm: [43, 50, 55, 58, 62],
  A7: [45, 52, 55, 61, 64],
  Em7: [40, 47, 50, 55, 59, 64],
  Cmaj7: [48, 52, 55, 59, 64],
  B7: [47, 51, 57, 59, 66],
};

function _repeatSection(bars: SongBar[], times: number): SongBar[] {
  const out: SongBar[] = [];
  for (let i = 0; i < times; i++) out.push(...bars);
  return out;
}

function makeSong(
  id: string,
  title: string,
  artistStyle: string,
  tag: string,
  bpm: number,
  style: SongGenreStyle,
  audioUrl: string,
  durationSec: number,
  bars: SongBar[],
): SongScore {
  return {
    id,
    title,
    artistStyle,
    tag,
    bpm,
    style,
    audioUrl,
    license: "Kevin MacLeod · CC BY 4.0",
    durationSec,
    bars,
  };
}

const SONG_SCORES: SongScore[] = [
  // 1. Cool Rock · 湾区摇滚夜 (Kevin MacLeod — CC BY 4.0, Real Studio MP3)
  makeSong("cool_rock", "Cool Rock · 湾区摇滚夜", "电音摇滚 · 无版权", "🔥 必点", 118, "rock", "./audio/concert/cool_rock.mp3", 139, [
    { chord: C_CHORDS.F, bass: 41, melody: [72, 69, 67, 65, 67, 69, 67, null], strum: "D-DU-UDU", lyric: "🎸 [前奏] 《Cool Rock》电吉他与架子鼓炸裂开场！" },
    { chord: C_CHORDS.Dm, bass: 38, melody: [72, 69, 67, 65, 62, 65, 67, null], strum: "D-DU-UDU", lyric: "🎸 [前奏] 篝火映红大鹏湾，全场举起荧光棒！" },
    { chord: C_CHORDS.Bb, bass: 46, melody: [74, 72, 70, 69, 67, 65, 67, 69], strum: "DDUDUDUD", lyric: "🎤 海风吹散白天的疲惫，霓虹点亮整片海岸" },
    { chord: C_CHORDS.C, bass: 36, melody: [67, null, null, null, 60, 62, 65, 67], strum: "DDUDUDUD", lyric: "🎤 吉他扫弦和浪花共振，今晚属于摇滚与自由！" },
    { chord: C_CHORDS.F, bass: 41, melody: [69, 67, 65, null, 60, 62, 65, 67], strum: "DDUDUDUD", lyric: "🔥 鼓点加速，贝斯低音震动整片沙滩！" },
    { chord: C_CHORDS.Dm, bass: 38, melody: [69, 67, 65, 62, null, null, 60, 62], strum: "DDUDUDUD", lyric: "🔥 按下 1-8 或空格键，与乐队即兴合奏 Solo！" },
    { chord: C_CHORDS.Bb, bass: 46, melody: [65, 65, 67, 69, 67, 65, 62, 65], strum: "DDUDUDUD", lyric: "🔥 穿过山海与夜色，把热爱唱给整座湾区听！" },
    { chord: C_CHORDS.C, bass: 36, melody: [67, null, 69, 67, 72, null, null, null], strum: "DDUDUDUD", lyric: "🔥 全场欢呼！舞台聚光灯随节奏闪耀！" },
    { chord: C_CHORDS.F, bass: 41, melody: [72, 72, 74, 72, 69, 65, 69, 72], strum: "DDUDUDUD", lyric: "✨ 吉他主音高燃推进，海浪与掌声此起彼伏！" },
    { chord: C_CHORDS.C, bass: 36, melody: [72, 74, 76, 74, 72, null, 67, 69], strum: "D-DU-UDU", lyric: "✨ 感谢 Kevin MacLeod (CC BY 4.0) 提供的正版无版权摇滚乐曲" },
    { chord: C_CHORDS.Bb, bass: 46, melody: [70, 69, 67, 65, 67, 69, 72, null], strum: "D-DU-UDU", lyric: "✨ 篝火燃烧，下一首海滨金曲即将接力..." },
    { chord: C_CHORDS.F, bass: 41, melody: [69, null, 65, null, 65, null, null, null], strum: "D---D---", lyric: "✨ [尾奏] 谢谢大鹏湾的每一位乐迷！" },
  ]),

  // 2. Carefree · 大鹏湾晴空 (Kevin MacLeod — CC BY 4.0, Real Studio MP3)
  makeSong("carefree", "Carefree · 大鹏湾晴空", "阳光民谣 · 无版权", "☀️ 轻快", 116, "folk", "./audio/concert/carefree.mp3", 205, [
    { chord: C_CHORDS.G, bass: 43, melody: [67, 71, 74, 71, 67, 71, 74, 71], strum: "A-A-A-A-", lyric: "☀️ [前奏] 《Carefree》轻快尤克里里与木吉他响起..." },
    { chord: C_CHORDS.Em, bass: 40, melody: [64, 67, 71, 67, 64, 67, 71, 67], strum: "D-DU-UDU", lyric: "☀️ 沿着环海绿道骑行，阳光洒满大鹏湾的沙滩" },
    { chord: C_CHORDS.G, bass: 43, melody: [71, 74, 74, 76, 74, 71, 67, null], strum: "D-DU-UDU", lyric: "🎤 帐篷外炭火微暖，手里的冰饮冒着清爽气泡" },
    { chord: C_CHORDS.D, bass: 38, melody: [69, 71, 74, 71, 69, null, 66, null], strum: "D-DU-UDU", lyric: "🎤 把城市里的忙碌与压力，都交给海风轻轻吹散" },
    { chord: C_CHORDS.Em, bass: 40, melody: [67, 71, 71, 74, 71, 67, 64, null], strum: "D-DU-UDU", lyric: "🌟 拍起手来，跟着轻快鼓点一起摇摆！" },
    { chord: C_CHORDS.C, bass: 36, melody: [64, 67, 72, 71, 69, 67, 64, null], strum: "DDUDUDUD", lyric: "🌟 今夜不需要赶路，只需享受海边的好时光" },
    { chord: C_CHORDS.G, bass: 43, melody: [74, 74, 76, 74, 71, 67, 71, 74], strum: "DDUDUDUD", lyric: "🌟 吉他、贝斯与鼓点默契合奏，笑声飘向海面" },
    { chord: C_CHORDS.D, bass: 38, melody: [74, 71, 69, 66, 69, 71, 74, null], strum: "D-DU-UDU", lyric: "✨ 无忧无虑的大鹏湾，愿你永远自在如风！" },
    { chord: C_CHORDS.C, bass: 36, melody: [72, 71, 69, 67, 69, 71, 69, null], strum: "A-A-A-A-", lyric: "✨ 旋律轻扬，海浪替我们打着温柔节拍..." },
    { chord: C_CHORDS.G, bass: 43, melody: [67, null, 71, null, 74, null, null, null], strum: "D---D---", lyric: "✨ [尾奏] 《Carefree》— Kevin MacLeod (CC BY 4.0)" },
  ]),

  // 3. Bossa Antigua · 落日海风 (Kevin MacLeod — CC BY 4.0, Real Studio MP3)
  makeSong("bossa_antigua", "Bossa Antigua · 落日海风", "海滨波萨 · 无版权", "🌊 海风", 104, "ballad", "./audio/concert/bossa_antigua.mp3", 262, [
    { chord: C_CHORDS.C, bass: 36, melody: [64, 67, 72, 71, 67, null, 64, null], strum: "A-A-A-A-", lyric: "🌊 [前奏] 《Bossa Antigua》慵懒海滨波萨诺瓦前奏..." },
    { chord: C_CHORDS.G, bass: 43, melody: [62, 67, 71, 69, 67, null, 62, null], strum: "A-A-A-A-", lyric: "🌊 夕阳沉入伶仃洋，金橘色晚霞铺满整片海面" },
    { chord: C_CHORDS.Am, bass: 45, melody: [69, 72, 76, 74, 72, 71, 69, null], strum: "D-DU-UDU", lyric: "🎤 尼龙弦吉他轻轻拨动，咸咸的晚风拂过面颊" },
    { chord: C_CHORDS.Em, bass: 40, melody: [67, 71, 74, 71, 67, null, 64, null], strum: "D-DU-UDU", lyric: "🎤 礁石旁灯塔亮起，远处归港的渔船闪烁微光" },
    { chord: C_CHORDS.F, bass: 41, melody: [65, 69, 72, 74, 72, 69, 65, null], strum: "D-DU-UDU", lyric: "🌠 这一刻慢下来，听浪花与吉他温柔对话" },
    { chord: C_CHORDS.C, bass: 36, melody: [72, 74, 76, 74, 72, null, 67, null], strum: "D-DU-UDU", lyric: "🌠 键盘手弹起温暖电钢和弦，海风替我们和声" },
    { chord: C_CHORDS.Dm, bass: 38, melody: [69, 72, 74, 72, 69, 67, 65, null], strum: "A-A-A-A-", lyric: "✨ 举起手中的精酿，敬这片温柔的大鹏海岸..." },
    { chord: C_CHORDS.C, bass: 36, melody: [64, null, 67, null, 72, null, null, null], strum: "D---D---", lyric: "✨ [尾奏] 《Bossa Antigua》— Kevin MacLeod (CC BY 4.0)" },
  ]),

  // 4. Wallpaper · 星辰与海 (Kevin MacLeod — CC BY 4.0, Real Studio MP3)
  makeSong("wallpaper", "Wallpaper · 星辰与海", "明快流行 · 无版权", "🌌 星空", 120, "pop", "./audio/concert/wallpaper.mp3", 219, [
    { chord: C_CHORDS.A, bass: 45, melody: [69, 73, 76, 73, 69, 73, 76, null], strum: "D-DU-UDU", lyric: "🌌 [前奏] 《Wallpaper》明亮节拍响起，海滩星空闪耀！" },
    { chord: C_CHORDS.E, bass: 40, melody: [68, 71, 76, 71, 68, 71, 76, null], strum: "D-DU-UDU", lyric: "🎤 抬头望见满天繁星，低头听见温柔潮声" },
    { chord: C_CHORDS.Fsm, bass: 42, melody: [69, 73, 76, 73, 69, 73, 73, 71], strum: "DDUDUDUD", lyric: "🎤 舞台灯光点亮夏夜，荧光棒汇成金色星海" },
    { chord: C_CHORDS.D, bass: 38, melody: [71, 73, 74, 73, 71, 69, 66, null], strum: "DDUDUDUD", lyric: "🎉 跟着轻快节奏打拍子，今晚所有烦恼全部清空！" },
    { chord: C_CHORDS.A, bass: 45, melody: [76, 76, 73, 76, 78, 76, 73, 69], strum: "DDUDUDUD", lyric: "🎉 山海之间，有歌有海有并肩同行的朋友！" },
    { chord: C_CHORDS.E, bass: 40, melody: [76, 76, 73, 76, 78, 76, 71, null], strum: "DDUDUDUD", lyric: "🎉 随时按 1-8 加入合奏，为这段旋律添彩！" },
    { chord: C_CHORDS.Bm, bass: 47, melody: [71, 73, 74, 76, 74, 73, 71, null], strum: "D-DU-UDU", lyric: "✨ 星光落在海面，明天又是闪闪发光的一天" },
    { chord: C_CHORDS.A, bass: 45, melody: [73, null, 69, null, 69, null, null, null], strum: "D---D---", lyric: "✨ [尾奏] 《Wallpaper》— Kevin MacLeod (CC BY 4.0)" },
  ]),

  // 5. Backbay Lounge · 深夜港湾 (Kevin MacLeod — CC BY 4.0, Real Studio MP3)
  makeSong("backbay_lounge", "Backbay Lounge · 深夜港湾", "深夜爵士 · 无版权", "🌙 深夜", 86, "minor_folk", "./audio/concert/backbay_lounge.mp3", 232, [
    { chord: C_CHORDS.Dm, bass: 38, melody: [62, 65, 69, 65, 62, 65, 69, null], strum: "A-A-A-A-", lyric: "🌙 [前奏] 《Backbay Lounge》深夜电钢与爵士贝斯缓缓流淌..." },
    { chord: C_CHORDS.Am, bass: 45, melody: [60, 64, 69, 64, 60, 64, 69, null], strum: "A-A-A-A-", lyric: "🌙 深夜深圳湾灯火通明，海边却静得像温柔梦境" },
    { chord: C_CHORDS.Bb, bass: 46, melody: [65, 65, 69, 67, 65, 62, 65, null], strum: "D-DU-UDU", lyric: "🎤 一杯冰饮，一堆篝火，听乐队奏响城市夜曲" },
    { chord: C_CHORDS.F, bass: 41, melody: [69, 67, 65, 69, 69, null, null, null], strum: "D-DU-UDU", lyric: "🎤 温柔鼓刷轻扫，电钢琴和弦在夜色中回荡" },
    { chord: C_CHORDS.Gm, bass: 43, melody: [67, 69, 70, 69, 67, 65, 62, null], strum: "D-DU-UDU", lyric: "🌙 把远方的思念与心事，都交给今晚的潮汐" },
    { chord: C_CHORDS.Dm, bass: 38, melody: [69, 67, 65, 62, 65, 69, null, null], strum: "D-DU-UDU", lyric: "🌙 若所有奔赴都有回响，愿你安暖无恙" },
    { chord: C_CHORDS.A7, bass: 45, melody: [69, 67, 64, 61, 64, null, null, null], strum: "A-A-A-A-", lyric: "✨ 炉火依旧温热，晚风把余音吹散在海面..." },
    { chord: C_CHORDS.Dm, bass: 38, melody: [62, null, 65, null, 62, null, null, null], strum: "D---D---", lyric: "✨ [尾奏] 《Backbay Lounge》— Kevin MacLeod (CC BY 4.0)" },
  ]),

  // 6. Funkorama · 海边复古放克 (Kevin MacLeod — CC BY 4.0, Real Studio MP3)
  makeSong("funkorama", "Funkorama · 海边复古放克", "复古放克 · 无版权", "🕺 派对", 116, "funk", "./audio/concert/funkorama.mp3", 229, [
    { chord: C_CHORDS.Em7, bass: 40, melody: [64, 67, 71, 67, 74, 71, 67, null], strum: "D-DU-UDU", lyric: "🕺 [前奏] 《Funkorama》复古放克贝斯与吉他律动切入！" },
    { chord: C_CHORDS.A7, bass: 45, melody: [67, 69, 73, 69, 76, 73, 69, null], strum: "DDUDUDUD", lyric: "🕺 霓虹灯架闪烁，沙滩荧光棒一起举起来！" },
    { chord: C_CHORDS.Cmaj7, bass: 36, melody: [71, 72, 76, 74, 72, 71, 67, null], strum: "DDUDUDUD", lyric: "🔥 别再看手机啦，跟着放克鼓点一起摇摆！" },
    { chord: C_CHORDS.B7, bass: 47, melody: [71, 71, 75, 73, 71, 69, 66, null], strum: "DDUDUDUD", lyric: "🔥 电风琴与吉他切音交替，海滩派对火力全开！" },
    { chord: C_CHORDS.Em7, bass: 40, melody: [79, 79, 76, 79, 83, 79, 76, 74], strum: "DDUDUDUD", lyric: "🔥 Oh yeah! 大鹏湾音乐节的夜晚永不打烊！" },
    { chord: C_CHORDS.A7, bass: 45, melody: [76, 76, 73, 76, 79, 76, 73, null], strum: "DDUDUDUD", lyric: "🔥 Keep grooving! 把双手举向星空感受夏夜热浪！" },
    { chord: C_CHORDS.Cmaj7, bass: 36, melody: [76, 74, 72, 71, 69, 67, 64, null], strum: "D-DU-UDU", lyric: "✨ 节奏渐收，欢呼声响彻整个沙滩！" },
    { chord: C_CHORDS.Em7, bass: 40, melody: [76, null, 71, null, 64, null, null, null], strum: "D---D---", lyric: "✨ [尾奏] 《Funkorama》— Kevin MacLeod (CC BY 4.0)" },
  ]),
];

export const CONCERT_SONG_LIST: readonly ConcertSongMeta[] = SONG_SCORES.map(
  ({ id, title, artistStyle, bpm, durationSec, tag, audioUrl, license }) => ({
    id,
    title,
    artistStyle,
    bpm,
    durationSec,
    tag,
    audioUrl,
    license,
  }),
);

export type ConcertBandRole = "vocal_guitar" | "drums" | "bass" | "keys";

export interface ConcertBandMix {
  drums: boolean;
  bass: boolean;
  keys: boolean;
  lead: boolean;
}

export interface ConcertPlayerState {
  currentSongId: string;
  playing: boolean;
  progress: number;
  elapsedSec: number;
  durationSec: number;
  lyric: string;
  bandMix: ConcertBandMix;
  playerRole: ConcertBandRole;
  customSongs: ConcertSongMeta[];
}

function midiToHz(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

// One bit per eighth-note subdivision of a four-beat bar.
function drumHandPattern(sparse: boolean, kind: "snare" | "hat"): number {
  if (kind === "snare") return sparse ? 0b00010000 : 0b01000100;
  return sparse ? 0b01010101 : 0b11111111;
}

export function createConcertSongPlayer(options: {
  getAudioCtx: () => AudioContext | null;
  onStrum?: (intensity: number) => void;
}) {
  let currentScore: SongScore = SONG_SCORES[0]!;
  let playing = false;
  let stepIndex = 0; // eighth-note index (0 .. bars.length * 8 - 1)
  let stepAccum = 0;
  let elapsedSec = 0;
  let lastLyric = "";
  let playerRole: ConcertBandRole = "vocal_guitar";
  const bandMix: ConcertBandMix = { drums: true, bass: true, keys: true, lead: true };

  // Real audio file playback (both bundled CC BY 4.0 MP3s and user-imported local MP3/WAV/M4A)
  interface CustomTrack {
    meta: ConcertSongMeta;
    url: string;
  }
  const customTracks: CustomTrack[] = [];
  let activeCustomId: string | null = null;
  let playingRealAudio = false;
  let customAudioEl: HTMLAudioElement | null = null;
  const stopCustomAudio = () => {
    if (customAudioEl) {
      customAudioEl.pause();
      customAudioEl.currentTime = 0;
    }
    activeCustomId = null;
    playingRealAudio = false;
  };

  // True 5-Bus Stereo Studio Mixer (Master DynamicsCompressor + per-instrument StereoPanner & GainNode)
  interface StudioBuses {
    ctx: AudioContext;
    drums: GainNode;
    bass: GainNode;
    keys: GainNode;
    guitar: GainNode;
    lead: GainNode;
  }
  let buses: StudioBuses | null = null;
  const ensureBuses = (ctx: AudioContext): StudioBuses => {
    if (buses && buses.ctx === ctx) return buses;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 18;
    comp.ratio.value = 4;
    comp.attack.value = 0.005;
    comp.release.value = 0.16;
    const master = ctx.createGain();
    master.gain.value = 1.18;
    comp.connect(master).connect(ctx.destination);

    const makeBus = (pan: number, gainVal: number) => {
      const g = ctx.createGain();
      g.gain.value = gainVal;
      if (typeof ctx.createStereoPanner === "function") {
        const p = ctx.createStereoPanner();
        p.pan.value = pan;
        g.connect(p).connect(comp);
      } else {
        g.connect(comp);
      }
      return g;
    };
    buses = {
      ctx,
      drums: makeBus(0.0, bandMix.drums ? 1.0 : 0.0001),
      bass: makeBus(-0.22, bandMix.bass ? 1.0 : 0.0001),
      keys: makeBus(0.45, bandMix.keys ? 1.0 : 0.0001),
      guitar: makeBus(-0.42, 0.85),
      lead: makeBus(0.0, bandMix.lead ? 1.0 : 0.0001),
    };
    return buses;
  };

  const syncBusGains = () => {
    if (!buses) return;
    const now = buses.ctx.currentTime;
    buses.drums.gain.setTargetAtTime(bandMix.drums ? 1.0 : 0.0001, now, 0.04);
    buses.bass.gain.setTargetAtTime(bandMix.bass ? 1.0 : 0.0001, now, 0.04);
    buses.keys.gain.setTargetAtTime(bandMix.keys ? 1.0 : 0.0001, now, 0.04);
    buses.lead.gain.setTargetAtTime(bandMix.lead ? 1.0 : 0.0001, now, 0.04);
  };

  const playRhodesChord = (ctx: AudioContext, dest: AudioNode, notes: number[], startTime: number, dur: number, sparkle = false) => {
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, startTime);
    out.gain.exponentialRampToValueAtTime(sparkle ? 0.11 : 0.13, startTime + 0.018);
    out.gain.exponentialRampToValueAtTime(0.055, startTime + dur * 0.55);
    out.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(sparkle ? 3400 : 2200, startTime);
    filter.frequency.exponentialRampToValueAtTime(950, startTime + dur);
    filter.connect(out).connect(dest);

    const voices = notes.slice(0, 4);
    voices.forEach((midi, idx) => {
      const t0 = startTime + (sparkle ? idx * 0.032 : idx * 0.006);
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(midiToHz(midi + (sparkle ? 24 : 12)), t0);
      const chorus = ctx.createOscillator();
      chorus.type = "triangle";
      chorus.frequency.setValueAtTime(midiToHz(midi + (sparkle ? 24 : 12)) * 1.0035, t0);
      const cg = ctx.createGain();
      cg.gain.value = 0.28;
      osc.connect(filter);
      chorus.connect(cg).connect(filter);
      osc.start(t0);
      chorus.start(t0);
      osc.stop(t0 + dur + 0.03);
      chorus.stop(t0 + dur + 0.03);
      osc.onended = () => {
        osc.disconnect();
        chorus.disconnect();
        cg.disconnect();
        if (idx === 0) { filter.disconnect(); out.disconnect(); }
      };
    });
  };

  const playPluckedString = (ctx: AudioContext, dest: AudioNode, hz: number, startTime: number, dur: number, vol: number, style: SongGenreStyle) => {
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, startTime);
    out.gain.exponentialRampToValueAtTime(vol, startTime + 0.006);
    out.gain.exponentialRampToValueAtTime(vol * (style === "rock" ? 0.65 : 0.32), startTime + dur * 0.35);
    out.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    const filter = ctx.createBiquadFilter();
    filter.type = style === "funk" ? "bandpass" : "lowpass";
    filter.Q.value = style === "funk" ? 3.5 : style === "rock" ? 1.8 : 0.8;
    filter.frequency.setValueAtTime(
      style === "funk" ? 1850 : style === "rock" ? 3400 : Math.min(4800, hz * 5.0),
      startTime,
    );
    filter.frequency.exponentialRampToValueAtTime(
      style === "funk" ? 650 : Math.max(420, hz * 1.6),
      startTime + dur,
    );

    const osc1 = ctx.createOscillator();
    osc1.type = style === "rock" || style === "funk" ? "sawtooth" : "triangle";
    osc1.frequency.setValueAtTime(hz, startTime);

    const osc2 = ctx.createOscillator();
    osc2.type = style === "ballad" ? "sine" : "sawtooth";
    osc2.frequency.setValueAtTime(style === "rock" ? hz * 1.498 : hz * 2, startTime);
    const g2 = ctx.createGain();
    g2.gain.value = style === "rock" ? 0.45 : style === "pop" ? 0.25 : 0.16;

    osc1.connect(filter);
    osc2.connect(g2).connect(filter);
    filter.connect(out).connect(dest);

    osc1.start(startTime);
    osc2.start(startTime);
    osc1.stop(startTime + dur + 0.03);
    osc2.stop(startTime + dur + 0.03);
    osc1.onended = () => {
      osc1.disconnect();
      osc2.disconnect();
      g2.disconnect();
      filter.disconnect();
      out.disconnect();
    };
  };

  const playBass = (ctx: AudioContext, dest: AudioNode, midi: number, startTime: number, dur: number) => {
    const hz = midiToHz(midi - 12);
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, startTime);
    out.gain.exponentialRampToValueAtTime(0.26, startTime + 0.010);
    out.gain.exponentialRampToValueAtTime(0.14, startTime + dur * 0.55);
    out.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = 2.4;
    filter.frequency.setValueAtTime(620, startTime);
    filter.frequency.exponentialRampToValueAtTime(160, startTime + dur);
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(hz, startTime);
    const sub = ctx.createOscillator();
    sub.type = "sine";
    sub.frequency.setValueAtTime(hz, startTime);
    osc.connect(filter);
    sub.connect(out);
    filter.connect(out).connect(dest);
    osc.start(startTime);
    sub.start(startTime);
    osc.stop(startTime + dur + 0.02);
    sub.stop(startTime + dur + 0.02);
    osc.onended = () => {
      osc.disconnect();
      sub.disconnect();
      filter.disconnect();
      out.disconnect();
    };
  };

  const playLead = (ctx: AudioContext, dest: AudioNode, midi: number, startTime: number, dur: number, style: SongGenreStyle) => {
    const hz = midiToHz(midi);
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, startTime);
    out.gain.exponentialRampToValueAtTime(style === "pop" ? 0.24 : 0.22, startTime + (style === "pop" ? 0.008 : 0.024));
    out.gain.exponentialRampToValueAtTime(style === "pop" ? 0.06 : 0.14, startTime + dur * 0.62);
    out.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    const filter = ctx.createBiquadFilter();
    filter.type = style === "rock" || style === "funk" ? "lowpass" : "bandpass";
    filter.frequency.value = style === "rock" ? 3200 : style === "funk" ? 2800 : Math.min(2400, hz * 2.2);
    filter.Q.value = style === "rock" ? 1.5 : 0.7;

    const osc = ctx.createOscillator();
    osc.type = style === "folk" || style === "ballad" ? "sine" : style === "pop" ? "triangle" : "sawtooth";
    osc.frequency.setValueAtTime(hz, startTime);

    const vib = ctx.createOscillator();
    vib.frequency.value = style === "ballad" || style === "minor_folk" ? 4.8 : 5.8;
    const vibGain = ctx.createGain();
    vibGain.gain.value = style === "pop" ? 0 : hz * 0.009;
    vib.connect(vibGain).connect(osc.frequency);

    const warm = ctx.createOscillator();
    warm.type = style === "ballad" ? "triangle" : "sine";
    warm.frequency.setValueAtTime(style === "ballad" ? hz * 2 : hz, startTime);
    const wg = ctx.createGain();
    wg.gain.value = style === "ballad" ? 0.25 : 0.45;

    osc.connect(filter);
    warm.connect(wg).connect(out);
    filter.connect(out).connect(dest);

    osc.start(startTime);
    warm.start(startTime);
    vib.start(startTime);
    osc.stop(startTime + dur + 0.03);
    warm.stop(startTime + dur + 0.03);
    vib.stop(startTime + dur + 0.03);
    osc.onended = () => {
      osc.disconnect();
      warm.disconnect();
      wg.disconnect();
      vib.disconnect();
      vibGain.disconnect();
      filter.disconnect();
      out.disconnect();
    };
  };

  const playDrum = (ctx: AudioContext, dest: AudioNode, kind: "kick" | "snare" | "hat" | "crash", startTime: number) => {
    if (kind === "kick") {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(155, startTime);
      osc.frequency.exponentialRampToValueAtTime(42, startTime + 0.11);
      gain.gain.setValueAtTime(0.34, startTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.22);
      osc.connect(gain).connect(dest);
      osc.start(startTime);
      osc.stop(startTime + 0.24);
      osc.onended = () => { osc.disconnect(); gain.disconnect(); };
      return;
    }
    if (kind === "snare") {
      // Snare drum shell body (200 Hz) + bright wire noise burst
      const body = ctx.createOscillator();
      const bg = ctx.createGain();
      body.type = "triangle";
      body.frequency.setValueAtTime(210, startTime);
      body.frequency.exponentialRampToValueAtTime(135, startTime + 0.07);
      bg.gain.setValueAtTime(0.18, startTime);
      bg.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.10);
      body.connect(bg).connect(dest);
      body.start(startTime);
      body.stop(startTime + 0.11);
      body.onended = () => { body.disconnect(); bg.disconnect(); };
    }
    const dur = kind === "crash" ? 0.55 : kind === "snare" ? 0.14 : 0.045;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = kind === "snare" ? "bandpass" : "highpass";
    filter.frequency.value = kind === "snare" ? 2100 : kind === "crash" ? 3800 : 7200;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(kind === "snare" ? 0.19 : kind === "crash" ? 0.14 : 0.065, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);
    src.connect(filter).connect(gain).connect(dest);
    src.start(startTime);
    src.stop(startTime + dur + 0.01);
    src.onended = () => { src.disconnect(); filter.disconnect(); gain.disconnect(); };
  };

  const triggerStep = (idx: number) => {
    const barIdx = Math.floor(idx / 8) % currentScore.bars.length;
    const eighth = idx % 8;
    const bar = currentScore.bars[barIdx]!;
    lastLyric = bar.lyric;

    const ctx = options.getAudioCtx();
    if (!ctx) return;
    if (ctx.state === "suspended") void ctx.resume();
    const b = ensureBuses(ctx);
    const now = ctx.currentTime;
    const eighthSec = 60 / currentScore.bpm / 2;

    // 1. Genre-styled guitar strum / arpeggio (panned left)
    const style = currentScore.style;
    const sym = bar.strum[eighth] ?? "-";
    if (sym === "D" || sym === "U") {
      const notes = sym === "D" ? bar.chord : [...bar.chord].reverse();
      const strumDur = style === "funk" ? eighthSec * 0.75 : style === "rock" ? eighthSec * 3.0 : eighthSec * 2.3;
      notes.forEach((midi, i) => {
        playPluckedString(ctx, b.guitar, midiToHz(midi), now + i * 0.012, strumDur, sym === "D" ? 0.055 : 0.04, style);
      });
      options.onStrum?.(sym === "D" ? 1.0 : 0.7);
    } else if (sym === "A") {
      const note = bar.chord[eighth % bar.chord.length]!;
      playPluckedString(ctx, b.guitar, midiToHz(note), now, eighthSec * 2.6, 0.068, style);
      options.onStrum?.(0.55);
    }

    // 2. Electric Bass groove (panned slightly left, genre-specific rhythm!)
    if (bandMix.bass) {
      if (style === "funk") {
        playBass(ctx, b.bass, eighth % 2 === 0 ? bar.bass : bar.bass + 12, now, eighthSec * 0.95);
      } else if (style === "ballad" || style === "minor_folk") {
        if (eighth === 0) playBass(ctx, b.bass, bar.bass, now, eighthSec * 5.2);
      } else {
        if (eighth === 0) playBass(ctx, b.bass, bar.bass, now, eighthSec * 2.8);
        else if (eighth === 3) playBass(ctx, b.bass, bar.bass + 7, now, eighthSec * 1.4);
        else if (eighth === 4) playBass(ctx, b.bass, bar.bass + 12, now, eighthSec * 2.2);
        else if (eighth === 6) playBass(ctx, b.bass, bar.bass + 7, now, eighthSec * 1.6);
      }
    }

    // 3. Stage Keyboard / Rhodes / Celesta (panned right)
    if (bandMix.keys) {
      if (style === "ballad") {
        if (eighth === 0 || eighth === 4) playRhodesChord(ctx, b.keys, bar.chord, now, eighthSec * 4.5, true);
      } else {
        if (eighth === 0) playRhodesChord(ctx, b.keys, bar.chord, now, eighthSec * 3.8, false);
        else if (eighth === 4) playRhodesChord(ctx, b.keys, bar.chord, now, eighthSec * 3.2, true);
      }
    }

    // 4. Genre-specific Acoustic Drum Kit (center)
    if (bandMix.drums) {
      const sparse = style === "ballad" || style === "minor_folk";
      const kick = style === "funk" ? eighth % 2 === 0 : eighth === 0 || (!sparse && eighth === 5);
      if (kick) playDrum(ctx, b.drums, "kick", now);
      if (style !== "funk" && !sparse && eighth === 0 && barIdx % 4 === 0) playDrum(ctx, b.drums, "crash", now);
      for (const kind of ["snare", "hat"] as const) {
        if (drumHandPattern(sparse, kind) & (1 << eighth)) playDrum(ctx, b.drums, kind, now);
      }
    }

    // 5. Genre-styled Lead Melody (center)
    const leadMidi = bar.melody[eighth];
    if (bandMix.lead && typeof leadMidi === "number" && leadMidi > 0) {
      let holdEighths = 1;
      for (let k = 1; k <= 3 && eighth + k < 8; k++) {
        if (bar.melody[eighth + k] === null) holdEighths++;
        else break;
      }
      playLead(ctx, b.lead, leadMidi, now, eighthSec * holdEighths * 0.96, style);
    }
  };

  return {
    addCustomFile(name: string, objectUrl: string): ConcertSongMeta {
      const id = `custom_${Date.now()}_${customTracks.length}`;
      const cleanTitle = name.replace(/\.[^.]+$/, "");
      const meta: ConcertSongMeta = {
        id,
        title: cleanTitle,
        artistStyle: "本地真歌",
        bpm: 100,
        durationSec: 180,
        tag: "🎧 真歌",
        isCustom: true,
      };
      customTracks.push({ meta, url: objectUrl });
      this.play(id);
      return meta;
    },
    play(songId?: string) {
      const custom = songId ? customTracks.find((c) => c.meta.id === songId) : null;
      if (custom) {
        activeCustomId = custom.meta.id;
        playingRealAudio = true;
        playing = true;
        elapsedSec = 0;
        stepAccum = 0;
        lastLyric = `🎧 正在现场播放本地真歌：《${custom.meta.title}》`;
        if (typeof Audio !== "undefined") {
          if (!customAudioEl) customAudioEl = new Audio();
          customAudioEl.pause();
          customAudioEl.volume = 0.78;
          customAudioEl.src = custom.url;
          customAudioEl.currentTime = 0;
          customAudioEl.onloadedmetadata = () => {
            if (customAudioEl && Number.isFinite(customAudioEl.duration)) {
              custom.meta.durationSec = Math.round(customAudioEl.duration);
            }
          };
          customAudioEl.onended = () => {
            if (playing) this.next();
          };
          void customAudioEl.play().catch(() => {});
        }
        return custom.meta;
      }
      stopCustomAudio();
      if (songId) {
        const found = SONG_SCORES.find((s) => s.id === songId);
        if (found) currentScore = found;
      }
      playing = true;
      stepIndex = 0;
      stepAccum = 0;
      elapsedSec = 0;
      lastLyric = currentScore.bars[0]?.lyric ?? "";
      // Play bundled real royalty-free MP3 if available in browser
      if (currentScore.audioUrl && typeof Audio !== "undefined") {
        playingRealAudio = true;
        if (!customAudioEl) customAudioEl = new Audio();
        customAudioEl.pause();
        customAudioEl.volume = 0.74;
        customAudioEl.src = currentScore.audioUrl;
        customAudioEl.currentTime = 0;
        customAudioEl.onloadedmetadata = () => {
          if (customAudioEl && Number.isFinite(customAudioEl.duration) && customAudioEl.duration > 5) {
            currentScore.durationSec = Math.round(customAudioEl.duration);
          }
        };
        customAudioEl.onended = () => {
          if (playing) this.next();
        };
        void customAudioEl.play().catch(() => {
          // Fallback to Web Audio multi-track synth if audio file blocked/missing
          playingRealAudio = false;
          triggerStep(0);
          stepIndex = 1;
        });
        options.onStrum?.(0.9);
        return currentScore;
      }
      triggerStep(0);
      stepIndex = 1;
      return currentScore;
    },
    toggle() {
      if (playingRealAudio && customAudioEl) {
        if (playing) {
          customAudioEl.pause();
          playing = false;
        } else {
          void customAudioEl.play().catch(() => {});
          playing = true;
        }
        return playing;
      }
      if (playing) {
        playing = false;
      } else {
        playing = true;
        if (stepIndex === 0) {
          triggerStep(0);
          stepIndex = 1;
        }
      }
      return playing;
    },
    stop() {
      stopCustomAudio();
      playing = false;
      stepIndex = 0;
      stepAccum = 0;
      elapsedSec = 0;
      lastLyric = "";
    },
    next() {
      const allIds = [...customTracks.map((c) => c.meta.id), ...SONG_SCORES.map((s) => s.id)];
      const curId = activeCustomId ?? currentScore.id;
      const idx = allIds.indexOf(curId);
      const nextId = allIds[(idx + 1) % allIds.length]!;
      return this.play(nextId);
    },
    update(dt: number) {
      if (!playing) return;
      if (playingRealAudio && customAudioEl) {
        elapsedSec = customAudioEl.currentTime || 0;
        const beatSec = 60 / (activeCustomId ? 108 : currentScore.bpm);
        stepAccum += Math.min(0.1, Math.max(0, dt));
        if (stepAccum >= beatSec) {
          stepAccum -= beatSec;
          options.onStrum?.(0.85);
        }
        if (!activeCustomId && currentScore.bars.length > 0) {
          const dur = Number.isFinite(customAudioEl.duration) && customAudioEl.duration > 5
            ? customAudioEl.duration
            : currentScore.durationSec;
          const frac = dur > 0 ? Math.min(0.999, Math.max(0, elapsedSec / dur)) : 0;
          const barIdx = Math.floor(frac * currentScore.bars.length);
          lastLyric = currentScore.bars[barIdx]?.lyric ?? lastLyric;
        }
        return;
      }
      const clampedDt = Math.min(0.1, Math.max(0, dt));
      elapsedSec += clampedDt;
      stepAccum += clampedDt;
      const eighthSec = 60 / currentScore.bpm / 2;
      const totalSteps = currentScore.bars.length * 8;
      while (stepAccum >= eighthSec) {
        stepAccum -= eighthSec;
        if (stepIndex >= totalSteps) {
          const idx = SONG_SCORES.findIndex((s) => s.id === currentScore.id);
          currentScore = SONG_SCORES[(idx + 1) % SONG_SCORES.length]!;
          stepIndex = 0;
          elapsedSec = 0;
        }
        triggerStep(stepIndex);
        stepIndex++;
      }
    },
    toggleBandPart(part: keyof ConcertBandMix) {
      bandMix[part] = !bandMix[part];
      syncBusGains();
      return { ...bandMix };
    },
    setPlayerRole(role: ConcertBandRole) {
      playerRole = role;
      if (role === "drums") bandMix.drums = true;
      else if (role === "bass") bandMix.bass = true;
      else if (role === "keys") bandMix.keys = true;
      syncBusGains();
      return playerRole;
    },
    drumStrokeLift(kind: "snare" | "hat"): number {
      if (!playing || !bandMix.drums) return 0.45;
      // Recorded songs have no isolated drum track. Follow the tempo grid of
      // the recording, using the same hand pattern as the synthesized score.
      const eighthSec = 30 / (activeCustomId ? 108 : currentScore.bpm);
      const step = playingRealAudio ? elapsedSec / eighthSec : Math.max(0, stepIndex - 1) + stepAccum / eighthSec;
      const pattern = drumHandPattern(!activeCustomId && (currentScore.style === "ballad" || currentScore.style === "minor_folk"), kind);
      const current = Math.floor(step);
      let lift = 1;
      for (let offset = 0; offset <= 1; offset++) {
        const tick = current + offset;
        if (!(pattern & (1 << (tick % 8)))) continue;
        const seconds = (step - tick) * eighthSec;
        const duration = seconds < 0 ? (kind === "snare" ? 0.135 : 0.075) : (kind === "snare" ? 0.09 : 0.085);
        const travel = Math.min(1, Math.abs(seconds) / duration);
        lift = Math.min(lift, travel * (2 - travel));
      }
      return lift;
    },
    getState(): ConcertPlayerState {
      if (activeCustomId) {
        const ct = customTracks.find((c) => c.meta.id === activeCustomId);
        const dur = (customAudioEl && Number.isFinite(customAudioEl.duration) ? customAudioEl.duration : ct?.meta.durationSec) ?? 180;
        return {
          currentSongId: activeCustomId,
          playing,
          progress: dur > 0 ? Math.min(1, elapsedSec / dur) : 0,
          elapsedSec,
          durationSec: Math.round(dur),
          lyric: lastLyric || `🎧 正在播放：${ct?.meta.title ?? "本地歌曲"}`,
          bandMix: { ...bandMix },
          playerRole,
          customSongs: customTracks.map((c) => c.meta),
        };
      }
      const totalSec = playingRealAudio && customAudioEl && Number.isFinite(customAudioEl.duration) && customAudioEl.duration > 5
        ? customAudioEl.duration
        : currentScore.durationSec;
      return {
        currentSongId: currentScore.id,
        playing,
        progress: totalSec > 0 ? Math.min(1, elapsedSec / totalSec) : 0,
        elapsedSec,
        durationSec: Math.round(totalSec),
        lyric: lastLyric || (currentScore.bars[0]?.lyric ?? ""),
        bandMix: { ...bandMix },
        playerRole,
        customSongs: customTracks.map((c) => c.meta),
      };
    },
  };
}
