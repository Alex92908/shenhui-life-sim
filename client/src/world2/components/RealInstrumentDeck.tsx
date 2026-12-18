import React, { useCallback, useEffect, useState } from "react";
import {
  playBassNote,
  playDrumPiece,
  playGuitarString,
  playPianoNote,
  strumGuitarChord,
  type BassStyle,
  type DrumPiece,
  type GuitarTimbre,
  type PianoTimbre,
} from "../audio/realInstrumentSynth";

export type BandInstrumentRole = "vocal_guitar" | "drums" | "bass" | "keys";

interface Props {
  role: BandInstrumentRole;
  onChangeRole?: (role: BandInstrumentRole) => void;
  onNotePlayed?: (label: string) => void;
}

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const isBlackKey = (semi: number) => [1, 3, 6, 8, 10].includes(((semi % 12) + 12) % 12);

// 2-octave computer keyboard layout (lower octave Z..M + S D G H J, upper octave Q..I + 2 3 5 6 7)
const PIANO_KEY_MAP: Record<string, number> = {
  KeyZ: 0, KeyS: 1, KeyX: 2, KeyD: 3, KeyC: 4, KeyV: 5, KeyG: 6, KeyB: 7, KeyH: 8, KeyN: 9, KeyJ: 10, KeyM: 11,
  KeyQ: 12, Digit2: 13, KeyW: 14, Digit3: 15, KeyE: 16, KeyR: 17, Digit5: 18, KeyT: 19, Digit6: 20, KeyY: 21, Digit7: 22, KeyU: 23, KeyI: 24,
};
const PIANO_KEY_LABEL: Record<number, string> = {
  0: "Z", 1: "S", 2: "X", 3: "D", 4: "C", 5: "V", 6: "G", 7: "B", 8: "H", 9: "N", 10: "J", 11: "M",
  12: "Q", 13: "2", 14: "W", 15: "3", 16: "E", 17: "R", 18: "5", 19: "T", 20: "6", 21: "Y", 22: "7", 23: "U", 24: "I",
};

const GUITAR_STRINGS = [
  { name: "1弦 E4", openMidi: 64, key: "KeyH" },
  { name: "2弦 B3", openMidi: 59, key: "KeyG" },
  { name: "3弦 G3", openMidi: 55, key: "KeyF" },
  { name: "4弦 D3", openMidi: 50, key: "KeyD" },
  { name: "5弦 A2", openMidi: 45, key: "KeyS" },
  { name: "6弦 E2", openMidi: 40, key: "KeyA" },
];

const GUITAR_CHORDS: ReadonlyArray<{ id: string; label: string; key: string; midis: number[] }> = [
  { id: "C", label: "C", key: "Digit1", midis: [48, 52, 55, 60, 64] },
  { id: "G", label: "G", key: "Digit2", midis: [43, 47, 50, 55, 59, 67] },
  { id: "Am", label: "Am", key: "Digit3", midis: [45, 52, 57, 60, 64] },
  { id: "Em", label: "Em", key: "Digit4", midis: [40, 47, 52, 55, 59, 64] },
  { id: "F", label: "F", key: "Digit5", midis: [41, 48, 53, 57, 60] },
  { id: "Dm", label: "Dm", key: "Digit6", midis: [50, 57, 62, 65] },
  { id: "D", label: "D", key: "Digit7", midis: [50, 57, 62, 66] },
  { id: "Bm7", label: "Bm7", key: "Digit8", midis: [47, 54, 57, 62, 66] },
];

const BASS_STRINGS = [
  { name: "1弦 G2", openMidi: 43 },
  { name: "2弦 D2", openMidi: 38 },
  { name: "3弦 A1", openMidi: 33 },
  { name: "4弦 E1", openMidi: 28 },
];

const DRUM_PADS: ReadonlyArray<{ piece: DrumPiece; label: string; shortcut: string; code: string; color: string }> = [
  { piece: "crash", label: "💥 吊镲 Crash", shortcut: "U", code: "KeyU", color: "#eab308" },
  { piece: "tom_high", label: "🥁 高通鼓 HT", shortcut: "R", code: "KeyR", color: "#38bdf8" },
  { piece: "tom_mid", label: "🥁 中通鼓 MT", shortcut: "T", code: "KeyT", color: "#0ea5e9" },
  { piece: "ride", label: "✨ 叮叮镲 Ride", shortcut: "I", code: "KeyI", color: "#f59e0b" },
  { piece: "hihat_open", label: "🔔 开踩镲 OHH", shortcut: "E", code: "KeyE", color: "#a855f7" },
  { piece: "hihat_closed", label: "🥢 闭踩镲 CHH", shortcut: "D", code: "KeyD", color: "#8b5cf6" },
  { piece: "snare", label: "⚡ 军鼓 Snare", shortcut: "F", code: "KeyF", color: "#ef4444" },
  { piece: "tom_floor", label: "🥁 落地鼓 FT", shortcut: "Y", code: "KeyY", color: "#0284c7" },
  { piece: "kick", label: "🔊 底鼓 Kick", shortcut: "B", code: "KeyB", color: "#f97316" },
];

const JAM_PROGRESSIONS: ReadonlyArray<{ id: string; name: string; chords: string[] }> = [
  { id: "pop", name: "流行 1-5-6-4", chords: ["C", "G", "Am", "F"] },
  { id: "canon", name: "卡农走向", chords: ["C", "G", "Am", "Em", "F", "C", "F", "G"] },
  { id: "rock", name: "摇滚 6-4-1-5", chords: ["Em", "C", "G", "D"] },
];

export const RealInstrumentDeck: React.FC<Props> = ({ role, onChangeRole, onNotePlayed }) => {
  const [collapsed, setCollapsed] = useState(false);
  const [octave, setOctave] = useState(4); // C4 middle
  const [sustain, setSustain] = useState(true);
  const [pianoTimbre, setPianoTimbre] = useState<PianoTimbre>("grand");
  const [guitarTimbre, setGuitarTimbre] = useState<GuitarTimbre>("acoustic");
  const [selectedChord, setSelectedChord] = useState(GUITAR_CHORDS[0]!);
  const [bassStyle, setBassStyle] = useState<BassStyle>("finger");
  const [activeFlash, setActiveFlash] = useState<string>("");
  const [lastPlayedLabel, setLastPlayedLabel] = useState<string>("点击键位或按键盘真实演奏");
  const [metroOn, setMetroOn] = useState(false);
  const [bpm, setBpm] = useState(108);
  const [beatStep, setBeatStep] = useState(0);
  const [progIdx, setProgIdx] = useState(0);
  const [noteCombo, setNoteCombo] = useState(0);

  // Real-time 4/4 Metronome & Jam Chord Progression Clock
  useEffect(() => {
    if (!metroOn || collapsed) return;
    const ms = Math.max(250, Math.round(60000 / bpm));
    const timer = window.setInterval(() => {
      setBeatStep((prev) => {
        const next = prev + 1;
        playDrumPiece(next % 4 === 0 ? "hihat_open" : "hihat_closed", next % 4 === 0 ? 0.45 : 0.25);
        return next;
      });
    }, ms);
    return () => window.clearInterval(timer);
  }, [metroOn, bpm, collapsed]);

  const activeProg = JAM_PROGRESSIONS[progIdx] ?? JAM_PROGRESSIONS[0]!;
  const targetBarChord = activeProg.chords[Math.floor(beatStep / 4) % activeProg.chords.length]!;
  const grade = noteCombo >= 24 ? "S" : noteCombo >= 12 ? "A" : noteCombo >= 5 ? "B" : "C";

  const flash = useCallback((id: string, label: string) => {
    setActiveFlash(id);
    setLastPlayedLabel(label);
    setNoteCombo((c) => c + 1);
    onNotePlayed?.(label);
    window.setTimeout(() => setActiveFlash((cur) => (cur === id ? "" : cur)), 160);
  }, [onNotePlayed]);

  const triggerPiano = useCallback((offset: number) => {
    const midi = octave * 12 + offset;
    const name = `${NOTE_NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
    playPianoNote(midi, pianoTimbre, 0.88, sustain);
    flash(`p-${offset}`, `🎹 ${name}`);
  }, [octave, pianoTimbre, sustain, flash]);

  const triggerGuitarStrum = useCallback((chord: (typeof GUITAR_CHORDS)[number], dir: "down" | "up" | "arpeggio") => {
    setSelectedChord(chord);
    strumGuitarChord(chord.midis, dir, guitarTimbre);
    flash(`gc-${chord.id}`, `🎸 ${chord.label} (${dir === "down" ? "下扫" : dir === "up" ? "上扫" : "分解"})`);
  }, [guitarTimbre, flash]);

  const triggerDrum = useCallback((piece: DrumPiece, label: string) => {
    playDrumPiece(piece, 0.94);
    flash(`dr-${piece}`, label);
  }, [flash]);

  // Real-time low-latency computer keyboard bindings per instrument
  useEffect(() => {
    if (collapsed) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;

      if (role === "keys") {
        const off = PIANO_KEY_MAP[e.code];
        if (off !== undefined) {
          e.preventDefault();
          e.stopPropagation();
          triggerPiano(off);
        }
      } else if (role === "vocal_guitar") {
        const ch = GUITAR_CHORDS.find((c) => c.key === e.code);
        if (ch) {
          e.preventDefault();
          e.stopPropagation();
          triggerGuitarStrum(ch, "down");
          return;
        }
        const stIdx = GUITAR_STRINGS.findIndex((s) => s.key === e.code);
        if (stIdx >= 0) {
          const st = GUITAR_STRINGS[stIdx]!;
          e.preventDefault();
          e.stopPropagation();
          playGuitarString(st.openMidi, guitarTimbre, 0.88);
          flash(`gs-${stIdx}-0`, `🎸 ${st.name}`);
        }
      } else if (role === "drums") {
        const pad = DRUM_PADS.find((p) => p.code === e.code || (e.code === "KeyJ" && p.piece === "snare") || (e.code === "KeyK" && p.piece === "hihat_closed"));
        if (pad) {
          e.preventDefault();
          e.stopPropagation();
          triggerDrum(pad.piece, pad.label);
        }
      } else if (role === "bass") {
        const idxMap: Record<string, [number, number]> = {
          Digit1: [3, 0], Digit2: [2, 0], Digit3: [1, 0], Digit4: [0, 0],
          KeyQ: [3, 3], KeyW: [3, 5], KeyE: [2, 3], KeyR: [2, 5], KeyT: [1, 5], KeyY: [0, 5],
        };
        const hit = idxMap[e.code];
        if (hit) {
          e.preventDefault();
          e.stopPropagation();
          const [sIdx, fret] = hit;
          const midi = BASS_STRINGS[sIdx]!.openMidi + fret;
          playBassNote(midi, bassStyle, 0.92);
          flash(`bs-${sIdx}-${fret}`, `🎸 Bass ${NOTE_NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [collapsed, role, triggerPiano, triggerGuitarStrum, triggerDrum, guitarTimbre, bassStyle, flash]);

  const pianoKeys = Array.from({ length: 25 }, (_, i) => i);

  return (
    <div
      style={{
        position: "fixed",
        left: "50%",
        bottom: 14,
        transform: "translateX(-50%)",
        zIndex: 88,
        width: "min(860px, 96vw)",
        borderRadius: 16,
        background: "linear-gradient(180deg, rgba(15,23,42,0.94), rgba(2,6,23,0.97))",
        border: "1.5px solid rgba(244,114,182,0.55)",
        boxShadow: "0 18px 48px rgba(0,0,0,0.65)",
        color: "#f8fafc",
        padding: collapsed ? "8px 14px" : "10px 14px 12px",
        fontFamily: "system-ui, -apple-system, 'PingFang SC', sans-serif",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: collapsed ? 0 : 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <span style={{ fontSize: 12.5, fontWeight: 800, color: "#f9a8d4" }}>🎛️ 真实乐器演奏台</span>
          {([
            ["keys", "🎹 钢琴键盘"],
            ["vocal_guitar", "🎸 吉他指板"],
            ["bass", "🎸 电贝斯"],
            ["drums", "🥁 9件架子鼓"],
          ] as const).map(([r, lbl]) => (
            <button
              key={r}
              type="button"
              onClick={() => onChangeRole?.(r)}
              style={{
                padding: "3px 9px",
                borderRadius: 999,
                fontSize: 11.5,
                fontWeight: 700,
                cursor: "pointer",
                border: role === r ? "1px solid #f472b6" : "1px solid rgba(148,163,184,0.3)",
                background: role === r ? "#be185d" : "#1e293b",
                color: "#fff",
              }}
            >
              {lbl}
            </button>
          ))}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={() => setMetroOn((v) => !v)}
            style={{
              padding: "3px 8px", borderRadius: 8, border: metroOn ? "1px solid #34d399" : "1px solid #475569",
              background: metroOn ? "#065f46" : "#1e293b", color: "#fff", fontSize: 11, fontWeight: 700, cursor: "pointer",
            }}
          >
            ⏱️ 节拍器 {metroOn ? `${bpm} BPM` : "关"}
          </button>
          {metroOn && (
            <>
              <button type="button" onClick={() => setBpm((b) => Math.max(72, b - 8))} style={{ padding: "2px 6px", borderRadius: 6, border: "none", background: "#334155", color: "#fff", fontSize: 11, cursor: "pointer" }}>-</button>
              <button type="button" onClick={() => setBpm((b) => Math.min(160, b + 8))} style={{ padding: "2px 6px", borderRadius: 6, border: "none", background: "#334155", color: "#fff", fontSize: 11, cursor: "pointer" }}>+</button>
              <button
                type="button"
                onClick={() => setProgIdx((i) => (i + 1) % JAM_PROGRESSIONS.length)}
                style={{ padding: "2px 8px", borderRadius: 6, border: "1px solid #f59e0b", background: "#451a03", color: "#fde68a", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
              >
                🎼 {activeProg.name} · 当前和弦 {targetBarChord} ({(beatStep % 4) + 1}/4)
              </button>
            </>
          )}
          {noteCombo > 0 && (
            <span style={{ fontSize: 11, color: "#38bdf8", fontWeight: 800 }}>
              🔥 {noteCombo}连击 · {grade}级
            </span>
          )}
          <span style={{ fontSize: 11.5, color: "#fde047", fontWeight: 700 }}>{lastPlayedLabel}</span>
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            style={{ padding: "3px 8px", borderRadius: 8, border: "1px solid #475569", background: "#1e293b", color: "#cbd5e1", fontSize: 11, cursor: "pointer" }}
          >
            {collapsed ? "展开演奏台 ▴" : "收起 ▾"}
          </button>
        </div>
      </div>

      {!collapsed && role === "keys" && (
        <div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8, flexWrap: "wrap", fontSize: 11.5 }}>
            <span>音色：</span>
            {([["grand", "三角钢琴"], ["rhodes", "Rhodes 电钢"], ["synth", "温暖合成器"]] as const).map(([t, l]) => (
              <button key={t} type="button" onClick={() => setPianoTimbre(t)} style={{ padding: "2px 8px", borderRadius: 6, border: "none", cursor: "pointer", background: pianoTimbre === t ? "#0284c7" : "#334155", color: "#fff", fontWeight: 700 }}>{l}</button>
            ))}
            <span>八度 C{octave - 1}–C{octave + 1}：</span>
            <button type="button" onClick={() => setOctave((o) => Math.max(2, o - 1))} style={{ padding: "2px 8px", borderRadius: 6, border: "none", background: "#334155", color: "#fff", cursor: "pointer" }}>-</button>
            <button type="button" onClick={() => setOctave((o) => Math.min(6, o + 1))} style={{ padding: "2px 8px", borderRadius: 6, border: "none", background: "#334155", color: "#fff", cursor: "pointer" }}>+</button>
            <button type="button" onClick={() => setSustain((s) => !s)} style={{ padding: "2px 8px", borderRadius: 6, border: "none", cursor: "pointer", background: sustain ? "#059669" : "#334155", color: "#fff", fontWeight: 700 }}>
              延音踏板 {sustain ? "开" : "关"}
            </button>
          </div>
          <div style={{ position: "relative", display: "flex", height: 96, userSelect: "none", gap: 2 }}>
            {pianoKeys.filter((k) => !isBlackKey(k)).map((k) => {
              const midi = octave * 12 + k;
              const lbl = `${NOTE_NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
              const active = activeFlash === `p-${k}`;
              return (
                <button
                  key={k}
                  type="button"
                  onMouseDown={() => triggerPiano(k)}
                  style={{
                    flex: 1, height: "100%", borderRadius: "0 0 6px 6px", border: "1px solid #94a3b8",
                    background: active ? "#38bdf8" : "#f8fafc", color: "#0f172a",
                    display: "flex", flexDirection: "column", justifyContent: "flex-end", alignItems: "center",
                    paddingBottom: 5, fontSize: 10, fontWeight: 800, cursor: "pointer",
                  }}
                >
                  <span>{lbl}</span>
                  <span style={{ fontSize: 9, color: "#64748b" }}>{PIANO_KEY_LABEL[k] ?? ""}</span>
                </button>
              );
            })}
            {/* Black sharp/flat keys overlay */}
            {pianoKeys.filter((k) => isBlackKey(k)).map((k) => {
              const whitesBefore = pianoKeys.slice(0, k).filter((w) => !isBlackKey(w)).length;
              const totalWhites = pianoKeys.filter((w) => !isBlackKey(w)).length;
              const leftPct = (whitesBefore / totalWhites) * 100 - (0.62 / totalWhites) * 50;
              const active = activeFlash === `p-${k}`;
              return (
                <button
                  key={k}
                  type="button"
                  onMouseDown={(e) => { e.stopPropagation(); triggerPiano(k); }}
                  style={{
                    position: "absolute", top: 0, left: `${leftPct}%`, width: `${(0.62 / totalWhites) * 100}%`,
                    height: 56, borderRadius: "0 0 5px 5px", border: "1px solid #020617",
                    background: active ? "#f472b6" : "#0f172a", color: "#e2e8f0",
                    display: "flex", flexDirection: "column", justifyContent: "flex-end", alignItems: "center",
                    paddingBottom: 4, fontSize: 9, fontWeight: 700, cursor: "pointer", zIndex: 3,
                  }}
                >
                  <span>{PIANO_KEY_LABEL[k] ?? "#"}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {!collapsed && role === "vocal_guitar" && (
        <div style={{ display: "grid", gap: 8 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", fontSize: 11.5 }}>
            <span>音色：</span>
            {([["acoustic", "木吉他"], ["clean_electric", "清音电吉他"], ["overdrive", "摇滚过载"]] as const).map(([t, l]) => (
              <button key={t} type="button" onClick={() => setGuitarTimbre(t)} style={{ padding: "2px 8px", borderRadius: 6, border: "none", cursor: "pointer", background: guitarTimbre === t ? "#ea580c" : "#334155", color: "#fff", fontWeight: 700 }}>{l}</button>
            ))}
            <span style={{ marginLeft: 6 }}>和弦 (1–8)：</span>
            {GUITAR_CHORDS.map((ch) => (
              <button
                key={ch.id}
                type="button"
                onMouseDown={() => triggerGuitarStrum(ch, "down")}
                style={{
                  padding: "3px 9px", borderRadius: 6, border: selectedChord.id === ch.id ? "1px solid #facc15" : "1px solid #475569",
                  background: activeFlash === `gc-${ch.id}` ? "#f59e0b" : selectedChord.id === ch.id ? "#7c2d12" : "#1e293b",
                  color: "#fff", fontWeight: 800, fontSize: 11.5, cursor: "pointer",
                }}
              >
                {ch.label}
              </button>
            ))}
            <button type="button" onMouseDown={() => triggerGuitarStrum(selectedChord, "up")} style={{ padding: "3px 8px", borderRadius: 6, border: "none", background: "#0284c7", color: "#fff", fontWeight: 700, cursor: "pointer" }}>↑ 上扫</button>
            <button type="button" onMouseDown={() => triggerGuitarStrum(selectedChord, "arpeggio")} style={{ padding: "3px 8px", borderRadius: 6, border: "none", background: "#7c3aed", color: "#fff", fontWeight: 700, cursor: "pointer" }}>🎵 分解拨弦</button>
          </div>
          {/* 6-String × 9-Fret Real Interactive Fretboard */}
          <div style={{ display: "grid", gap: 3, background: "#291c14", border: "1px solid #78350f", borderRadius: 8, padding: 6 }}>
            {GUITAR_STRINGS.map((st, sIdx) => (
              <div key={st.name} style={{ display: "grid", gridTemplateColumns: "62px repeat(9, 1fr)", gap: 2, alignItems: "center" }}>
                <span style={{ fontSize: 10.5, color: "#fde68a", fontWeight: 700 }}>{st.name}</span>
                {Array.from({ length: 9 }, (_, fret) => {
                  const midi = st.openMidi + fret;
                  const noteName = NOTE_NAMES[midi % 12];
                  const active = activeFlash === `gs-${sIdx}-${fret}`;
                  return (
                    <button
                      key={fret}
                      type="button"
                      onMouseDown={() => {
                        playGuitarString(midi, guitarTimbre, 0.88);
                        flash(`gs-${sIdx}-${fret}`, `🎸 ${st.name} ${fret}品 (${noteName})`);
                      }}
                      style={{
                        height: 20, borderRadius: 4, border: "1px solid rgba(251,191,36,0.22)",
                        background: active ? "#f59e0b" : fret === 0 ? "rgba(251,191,36,0.18)" : "rgba(15,23,42,0.55)",
                        color: active ? "#020617" : "#fef3c7", fontSize: 10, fontWeight: 700, cursor: "pointer",
                      }}
                    >
                      {fret === 0 ? noteName : `${fret}·${noteName}`}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}

      {!collapsed && role === "bass" && (
        <div style={{ display: "grid", gap: 8 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 11.5 }}>
            <span>演奏技法：</span>
            <button type="button" onClick={() => setBassStyle("finger")} style={{ padding: "2px 10px", borderRadius: 6, border: "none", cursor: "pointer", background: bassStyle === "finger" ? "#0284c7" : "#334155", color: "#fff", fontWeight: 700 }}>指弹 Fingerstyle</button>
            <button type="button" onClick={() => setBassStyle("slap")} style={{ padding: "2px 10px", borderRadius: 6, border: "none", cursor: "pointer", background: bassStyle === "slap" ? "#db2777" : "#334155", color: "#fff", fontWeight: 700 }}>击勾弦 Slap & Pop</button>
            <span style={{ color: "#94a3b8" }}>快捷键：1–4 空弦 · Q W E R T Y 低音律动</span>
          </div>
          <div style={{ display: "grid", gap: 4, background: "#171717", border: "1px solid #404040", borderRadius: 8, padding: 6 }}>
            {BASS_STRINGS.map((st, sIdx) => (
              <div key={st.name} style={{ display: "grid", gridTemplateColumns: "62px repeat(9, 1fr)", gap: 2, alignItems: "center" }}>
                <span style={{ fontSize: 10.5, color: "#93c5fd", fontWeight: 700 }}>{st.name}</span>
                {Array.from({ length: 9 }, (_, fret) => {
                  const midi = st.openMidi + fret;
                  const noteName = NOTE_NAMES[midi % 12];
                  const active = activeFlash === `bs-${sIdx}-${fret}`;
                  return (
                    <button
                      key={fret}
                      type="button"
                      onMouseDown={() => {
                        playBassNote(midi, bassStyle, 0.92);
                        flash(`bs-${sIdx}-${fret}`, `🎸 Bass ${noteName}${Math.floor(midi / 12) - 1} (${bassStyle})`);
                      }}
                      style={{
                        height: 24, borderRadius: 4, border: "1px solid rgba(56,189,248,0.25)",
                        background: active ? "#38bdf8" : fret === 0 ? "rgba(56,189,248,0.18)" : "rgba(30,41,59,0.7)",
                        color: active ? "#020617" : "#e0f2fe", fontSize: 10.5, fontWeight: 700, cursor: "pointer",
                      }}
                    >
                      {fret === 0 ? noteName : `${fret}·${noteName}`}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}

      {!collapsed && role === "drums" && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 8 }}>
          {DRUM_PADS.map((pad) => {
            const active = activeFlash === `dr-${pad.piece}`;
            return (
              <button
                key={pad.piece}
                type="button"
                onMouseDown={() => triggerDrum(pad.piece, pad.label)}
                style={{
                  padding: "12px 8px",
                  borderRadius: 10,
                  border: `1.5px solid ${pad.color}`,
                  background: active ? pad.color : "rgba(30,41,59,0.88)",
                  color: active ? "#020617" : "#f8fafc",
                  fontWeight: 800,
                  fontSize: 12,
                  cursor: "pointer",
                  transform: active ? "scale(0.95)" : "scale(1)",
                  transition: "transform 0.06s ease",
                }}
              >
                <div>{pad.label}</div>
                <div style={{ fontSize: 10, opacity: 0.78, marginTop: 2 }}>按键 [{pad.shortcut}]</div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
