/**
 * Natural human-grade Chinese speech synthesis for #world2 NPC dialogue & scenic narration.
 *
 * Tier 1: Server-synthesized Neural Human MP3 (/api/tts -> Microsoft Xiaoxiao/Yunxi/HiuGaai Neural)
 *         played through buffered HTMLAudioElement (zero stutter, natural human prosody, LRU cached).
 * Tier 2: De-stuttered Web Speech API fallback when offline or on static hosts:
 *         - Explicitly blacklists macOS robotic novelty voices (Eddy, Flo, Grandma, Reed, etc.)
 *         - Ranks Natural/Neural/Enhanced/Google/Tingting voices by naturalness + gender + locale
 *         - Keeps pitch=1.0 (avoids metallic pitch-shift DSP) & guards Chromium cancel/speak + GC bugs.
 */

export type VoiceGender = "female" | "male";
export type VoiceLocale = "zh-CN" | "zh-HK";

export interface VoiceProfile {
  gender: VoiceGender;
  locale: VoiceLocale;
  neuralVoice: string;
}

export interface SpeakOptions {
  speakerName?: string;
  gender?: VoiceGender;
  locale?: VoiceLocale;
  rate?: number;
  onEnd?: () => void;
  onError?: () => void;
}

const NOVELTY_VOICE_RE =
  /\b(eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley|albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox)\b/i;

const FEMALE_HINT_RE =
  /(小美|姐|妹|阿姨|婆|妈|娘|女|娜|婷|琳|雪|晴|怡|芳|丽|敏|瑶|洁|菲|欣|琪|雯|诗|佳|韵|婉|莹|玲|红|燕|霞|蕾|珊|薇|萍|梅|莲|兰|芝|慧|娟|翠|琴|芸|茜|彤|嫣|倩|静|淑|妙|婧|妍|妮|娇|媛)/;

const MALE_HINT_RE =
  /(哥|叔|爷|伯|爸|男|阿强|大伟|老王|老李|老张|老陈|阿明|阿辉|阿豪|阿俊|阿杰|强|伟|军|杰|涛|超|峰|磊|勇|刚|辉|鹏|浩|博|斌|凯|龙|虎|威|健|俊|国|保安|司机|师傅|警官|队长)/;

export function inferVoiceProfile(speakerName?: string, locale: VoiceLocale = "zh-CN"): VoiceProfile {
  let gender: VoiceGender = "female";
  if (speakerName) {
    if (FEMALE_HINT_RE.test(speakerName)) gender = "female";
    else if (MALE_HINT_RE.test(speakerName)) gender = "male";
  }
  const neuralVoice =
    locale === "zh-HK"
      ? gender === "male"
        ? "zh-HK-WanLungNeural"
        : "zh-HK-HiuGaaiNeural"
      : gender === "male"
        ? "zh-CN-YunxiNeural"
        : "zh-CN-XiaoxiaoNeural";
  return { gender, locale, neuralVoice };
}

let speakSeq = 0;
let activeAudio: HTMLAudioElement | null = null;
let activeAbort: AbortController | null = null;
let activeSpeakTimer: number | null = null;
let activeUtterance: SpeechSynthesisUtterance | null = null;
void activeUtterance;
let neuralTtsDisabledUntil = 0;

const audioUrlCache = new Map<string, string>();
const MAX_AUDIO_CACHE = 48;

let cachedVoices: SpeechSynthesisVoice[] = [];
let voicesHooked = false;

function ensureVoicesLoaded(): SpeechSynthesisVoice[] {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return [];
  if (!voicesHooked) {
    voicesHooked = true;
    const refresh = () => {
      try {
        cachedVoices = window.speechSynthesis.getVoices();
      } catch {
        cachedVoices = [];
      }
    };
    refresh();
    window.speechSynthesis.addEventListener?.("voiceschanged", refresh);
  }
  const live = window.speechSynthesis.getVoices();
  if (live.length > 0) cachedVoices = live;
  return cachedVoices;
}

function scoreBrowserVoice(voice: SpeechSynthesisVoice, profile: VoiceProfile): number {
  const lang = (voice.lang || "").toLowerCase().replace("_", "-");
  if (!lang.startsWith("zh")) return -1000;
  const name = voice.name || "";
  if (NOVELTY_VOICE_RE.test(name)) return -900;

  let score = 0;
  // Locale match
  if (profile.locale === "zh-HK") {
    if (lang.includes("hk") || lang.includes("yue")) score += 85;
    else if (lang.includes("cn") || lang.includes("hans")) score += 15;
  } else {
    if (lang === "zh-cn" || lang.includes("hans")) score += 55;
    else if (lang.includes("tw") || lang.includes("hant")) score += 25;
    else score += 15;
  }

  // Quality tier (Neural/Natural > Enhanced/Premium/Siri > Google > standard macOS Tingting/Lili)
  if (/natural|neural|online/i.test(name)) score += 90;
  else if (/premium|enhanced|siri/i.test(name)) score += 68;
  else if (/google\s*(普通话|國語|粵語|chinese)/i.test(name)) score += 60;
  else if (/xiaoxiao|yunxi|xiaoyi|yunjian|hiugaai|wanlung/i.test(name)) score += 85;
  else if (/tingting|lili|sinji|meijia|yu-shu|li-mu/i.test(name)) score += 35;

  // Prefer natural local/cloud female vs male voice matching
  const looksMale = /yunxi|yunjian|yunyang|wanlung|kangkang|li-mu|male|男/i.test(name);
  const looksFemale = /xiaoxiao|xiaoyi|hiugaai|tingting|lili|sinji|meijia|yaoyao|huihui|yu-shu|google\s*(普通话|國語|粵語)|female|女/i.test(name);
  if (profile.gender === "male") {
    if (looksMale) score += 20;
    else if (looksFemale) score -= 5;
  } else {
    if (looksFemale) score += 20;
    else if (looksMale) score -= 12;
  }

  return score;
}

export function pickBestBrowserChineseVoice(profile: VoiceProfile): SpeechSynthesisVoice | null {
  const voices = ensureVoicesLoaded();
  let best: SpeechSynthesisVoice | null = null;
  let bestScore = -500;
  for (const v of voices) {
    const s = scoreBrowserVoice(v, profile);
    if (s > bestScore) {
      bestScore = s;
      best = v;
    }
  }
  return best;
}

function splitIntoChunks(text: string): string[] {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (cleaned.length <= 55) return [cleaned];
  const parts = cleaned
    .split(/(?<=[。！？；!?])/)
    .map((s) => s.trim())
    .filter(Boolean);
  const chunks: string[] = [];
  let buf = "";
  for (const part of parts) {
    if (buf.length + part.length <= 55) {
      buf += part;
    } else {
      if (buf) chunks.push(buf);
      buf = part;
    }
  }
  if (buf) chunks.push(buf);
  return chunks.length > 0 ? chunks : [cleaned];
}

export function stopSpeech(): void {
  speakSeq++;
  if (activeAbort) {
    activeAbort.abort();
    activeAbort = null;
  }
  if (activeSpeakTimer !== null) {
    window.clearTimeout(activeSpeakTimer);
    activeSpeakTimer = null;
  }
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {
      // ignore
    }
    activeAudio = null;
  }
  activeUtterance = null;
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // ignore
    }
  }
}

function playBlobUrl(url: string, seq: number, onEnd?: () => void, onError?: () => void): Promise<boolean> {
  return new Promise((resolve) => {
    if (seq !== speakSeq) {
      resolve(false);
      return;
    }
    const audio = new Audio(url);
    audio.preload = "auto";
    audio.volume = 0.96;
    activeAudio = audio;
    audio.onended = () => {
      if (activeAudio === audio) activeAudio = null;
      if (seq === speakSeq) onEnd?.();
      resolve(true);
    };
    audio.onerror = () => {
      if (activeAudio === audio) activeAudio = null;
      onError?.();
      resolve(false);
    };
    audio.play().catch(() => {
      if (activeAudio === audio) activeAudio = null;
      resolve(false);
    });
  });
}

async function tryNeuralServerTts(
  text: string,
  profile: VoiceProfile,
  rate: number,
  seq: number,
  onEnd?: () => void,
): Promise<boolean> {
  if (typeof window === "undefined" || typeof fetch === "undefined") return false;
  if (Date.now() < neuralTtsDisabledUntil) return false;

  const ratePct = Math.round((rate - 1) * 100);
  const cacheKey = `${profile.neuralVoice}|${ratePct}|${text}`;
  const cachedUrl = audioUrlCache.get(cacheKey);
  if (cachedUrl) {
    return playBlobUrl(cachedUrl, seq, onEnd);
  }

  const controller = new AbortController();
  activeAbort = controller;
  const timeoutId = window.setTimeout(() => controller.abort(), 2400);

  try {
    const params = new URLSearchParams({
      text: text.slice(0, 320),
      voice: profile.neuralVoice,
      rate: String(ratePct),
    });
    const res = await fetch(`/api/tts?${params.toString()}`, {
      method: "GET",
      signal: controller.signal,
    });
    window.clearTimeout(timeoutId);
    if (activeAbort === controller) activeAbort = null;
    if (seq !== speakSeq) return true;

    if (res.status === 404 || res.status === 405) {
      // Static host without /api/tts — skip server probes for 2 minutes
      neuralTtsDisabledUntil = Date.now() + 120_000;
      return false;
    }
    if (!res.ok) return false;

    const ct = res.headers.get("content-type") ?? "";
    if (!ct.includes("audio")) return false;

    const blob = await res.blob();
    if (seq !== speakSeq || blob.size < 256) return false;

    const url = URL.createObjectURL(blob);
    if (audioUrlCache.size >= MAX_AUDIO_CACHE) {
      const oldestKey = audioUrlCache.keys().next().value;
      if (oldestKey !== undefined) {
        const oldUrl = audioUrlCache.get(oldestKey);
        if (oldUrl) URL.revokeObjectURL(oldUrl);
        audioUrlCache.delete(oldestKey);
      }
    }
    audioUrlCache.set(cacheKey, url);
    return playBlobUrl(url, seq, onEnd);
  } catch {
    window.clearTimeout(timeoutId);
    if (activeAbort === controller) activeAbort = null;
    return false;
  }
}

function speakWithBrowserFallback(
  text: string,
  profile: VoiceProfile,
  rate: number,
  seq: number,
  onEnd?: () => void,
  onError?: () => void,
): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    onEnd?.();
    return;
  }
  const synth = window.speechSynthesis;
  const wasBusy = synth.speaking || synth.pending;
  if (wasBusy) {
    try {
      synth.cancel();
    } catch {
      // ignore
    }
  }

  const chunks = splitIntoChunks(text);
  const voice = pickBestBrowserChineseVoice(profile);

  const speakChunk = (idx: number) => {
    if (seq !== speakSeq) return;
    if (idx >= chunks.length) {
      activeUtterance = null;
      onEnd?.();
      return;
    }
    const utter = new SpeechSynthesisUtterance(chunks[idx]!);
    utter.lang = voice?.lang || profile.locale;
    // Keep pitch at 1.0 to avoid macOS/Chrome metallic pitch-shift DSP stutter
    utter.pitch = 1.0;
    utter.rate = Math.max(0.92, Math.min(1.18, rate));
    utter.volume = 0.96;
    if (voice) utter.voice = voice;
    activeUtterance = utter;

    utter.onend = () => {
      if (seq !== speakSeq) return;
      speakChunk(idx + 1);
    };
    utter.onerror = () => {
      if (seq !== speakSeq) return;
      activeUtterance = null;
      onError?.();
    };
    try {
      synth.speak(utter);
    } catch {
      activeUtterance = null;
      onError?.();
    }
  };

  // Chromium drops/stutters the first syllable if speak() runs in the same tick as cancel()
  if (wasBusy) {
    activeSpeakTimer = window.setTimeout(() => {
      activeSpeakTimer = null;
      speakChunk(0);
    }, 65);
  } else {
    speakChunk(0);
  }
}

/** Speak a Chinese line smoothly using Neural MP3 TTS with de-stuttered Web Speech fallback. */
export function speakChineseLine(line: string, opts: SpeakOptions = {}): void {
  const cleaned = line.trim();
  if (!cleaned || typeof window === "undefined") return;

  stopSpeech();
  const seq = speakSeq;
  const profile = inferVoiceProfile(opts.speakerName, opts.locale ?? "zh-CN");
  if (opts.gender) {
    profile.gender = opts.gender;
    profile.neuralVoice =
      profile.locale === "zh-HK"
        ? opts.gender === "male"
          ? "zh-HK-WanLungNeural"
          : "zh-HK-HiuGaaiNeural"
        : opts.gender === "male"
          ? "zh-CN-YunxiNeural"
          : "zh-CN-XiaoxiaoNeural";
  }
  const rate = opts.rate ?? 1.04;

  // Warm voice list early so fallback is instantaneous if needed
  ensureVoicesLoaded();

  void tryNeuralServerTts(cleaned, profile, rate, seq, opts.onEnd).then((played) => {
    if (!played && seq === speakSeq) {
      speakWithBrowserFallback(cleaned, profile, rate, seq, opts.onEnd, opts.onError);
    }
  });
}
