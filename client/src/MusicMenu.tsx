import { MUSIC_PICKS, MUSIC_CREDITS, EXTRA_CREDITS, nowPlayingCredit, setKaraokeLang, type MusicPick } from "./sound";
import { VOICE_MODES, setVoiceMode, voiceMode } from "./round2/sounds";

interface MusicMenuProps {
  en: boolean;
  musicSel: MusicPick;
  onSelect: (pick: MusicPick) => void;
  onClose: () => void;
  onLivehouse: () => void;
  showToast: (message: string) => void;
  background?: { muted: boolean; toggle: () => void };
}

export function MusicMenu({ en, musicSel, onSelect, onClose, onLivehouse, showToast, background }: MusicMenuProps) {
  return (
<><button type="button" aria-label="关闭" onClick={onClose} className="fixed inset-0 z-[58] cursor-default" /><div role="dialog" aria-label={en ? "Background music" : "背景音乐"} className="menu-pop fixed bottom-20 right-3 z-[59] max-h-[min(70vh,32rem)] w-[min(20rem,calc(100vw-1.5rem))] overflow-y-auto p-1.5">
<p className="px-2.5 py-1.5 text-[11px] font-black text-[var(--dim)]">🎵 {en ? "Background music" : "背景音乐"}</p>
{background && <button type="button" className="menu-item" aria-pressed={background.muted} onClick={background.toggle}>
  {background.muted ? "🔇 背景音已关闭 · 恢复" : "🔇 关闭背景音乐与环境声"}
</button>}
{MUSIC_PICKS.map((m) => <button key={m.id} type="button" onClick={() => { onSelect(m.id); }} className={`menu-item ${musicSel === m.id ? "bg-[var(--surface2)]" : ""}`}>{m.emoji} {en ? m.en : m.zh}{musicSel === m.id && <span className="ml-auto">✓</span>}</button>)}
{(() => { const c = nowPlayingCredit(); if (!c) return null; return <p className="px-2.5 py-1 text-[10px] leading-snug text-[var(--dim)]">{en ? "Now playing: " : "正在播放："}{en ? c.en : c.zh}</p>; })()}
<details className="border-t border-[var(--line)] px-2.5 py-1.5">
<summary className="cursor-pointer text-[10px] font-black text-[var(--dim)]">{en ? "Track credits" : "曲目署名"}</summary>
<ul className="mt-1 max-h-36 space-y-1 overflow-y-auto text-[10px] leading-snug text-[var(--dim)]">
{MUSIC_CREDITS.map((c) => { const m = MUSIC_PICKS.find((p) => p.id === c.id); return <li key={c.id}><span className="font-black text-[var(--text)]">{m?.emoji} {en ? m?.en : m?.zh}</span><br />{en ? c.en : c.zh}</li>; })}
{EXTRA_CREDITS.map((c) => <li key={c.id}>{en ? c.en : c.zh}</li>)}
<li>{en ? "Sound effects: Mixkit — free for games, no credit required. Do not redistribute the raw files." : "音效：Mixkit，可免费放进游戏，不必署名。不要把原始文件单独再发出去。"}</li>
</ul>
</details>
<button type="button" onClick={onLivehouse} className="menu-item">🎧 {en ? "Musicians' originals (Livehouse)" : "听音乐人的原创（Livehouse）"}</button>
{/* round-2 (g S9): NPC voice mode + karaoke language */}
<p className="px-2.5 pb-1 pt-2 text-[11px] font-black text-[var(--dim)]">🗣️ {en ? "NPC voices — everyone talks in a different tone" : "NPC 说话声调 · 每个人都不一样"}</p>
{VOICE_MODES.map((v) => <button key={v.id} type="button" onClick={() => { setVoiceMode(v.id); showToast(en ? `Voice: ${v.en}` : `说话声：${v.zh}`); }} className={`menu-item ${voiceMode() === v.id ? "bg-[var(--surface2)]" : ""}`}>{en ? v.en : v.zh}{voiceMode() === v.id && <span className="ml-auto">✓</span>}</button>)}
<p className="px-2.5 pb-1 pt-2 text-[11px] font-black text-[var(--dim)]">🎤 {en ? "Karaoke lyrics" : "K 歌歌词语言"}</p>
<div className="flex gap-1 px-2.5 pb-2">
<button type="button" onClick={() => { setKaraokeLang("cn"); showToast("K 歌歌词：中文"); }} className="flex-1 rounded-full border border-[var(--line)] py-1.5 text-xs font-black">中文歌词</button>
<button type="button" onClick={() => { setKaraokeLang("en"); showToast("Karaoke lyrics: English"); }} className="flex-1 rounded-full border border-[var(--line)] py-1.5 text-xs font-black">English</button>
</div>
</div></>
  );
}
