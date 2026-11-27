import React, { useState } from "react";
import {
  DEFAULT_CHARACTER_CUSTOMIZATION,
  GBA_COSTUME_PRESETS,
  type CharacterCustomization,
} from "../gameplay/characterStudio";
import type { HeroIdentityLook } from "../gameplay/heroIdentityLooks";

type StudioTab = "presets" | "face" | "body" | "wardrobe";

const SKIN_SWATCHES = [0xf7d8c0, 0xeac09f, 0xdca984, 0xc68e66, 0x9c6b49, 0x6f472f];
const HAIR_SWATCHES = [0x141416, 0x2b1d14, 0x5c3a21, 0xa16207, 0xd1d5db, 0x38bdf8, 0xf472b6, 0x991b1b];
const EYE_SWATCHES = [0x2b1d12, 0x1e293b, 0x0369a1, 0x15803d, 0x7c2d12, 0x6d28d9];
const CLOTH_SWATCHES = [
  0x1e293b, 0x0f172a, 0xf8fafc, 0x0284c7, 0x0f766e, 0xe11d48, 0xb45309, 0xfacc15, 0x4f46e5, 0x334155,
];

const HAIR_STYLES: { id: CharacterCustomization["hairStyle"]; label: string }[] = [
  { id: "cropped", label: "都市短发" },
  { id: "long", label: "气质长发" },
  { id: "ponytail", label: "活力高马尾" },
  { id: "bun", label: "潮酷丸子头" },
  { id: "curls", label: "微卷港风" },
];

const HEADGEAR_OPTS: { id: HeroIdentityLook["headgear"]; label: string }[] = [
  { id: "none", label: "无帽饰" },
  { id: "baseball_cap", label: "棒球帽" },
  { id: "bucket_hat", label: "渔夫帽" },
  { id: "headphones", label: "降噪耳机" },
  { id: "hard_hat", label: "👷 工地安全帽" },
  { id: "police_cap", label: "👮 警帽" },
  { id: "helmet_yellow", label: "🛵 黄色头盔" },
  { id: "helmet_black", label: "🏍️ 暗黑头盔" },
];

const EYEWEAR_OPTS: { id: HeroIdentityLook["eyewear"]; label: string }[] = [
  { id: "none", label: "无眼镜" },
  { id: "smart_glasses", label: "👓 智能AR眼镜" },
  { id: "aviator", label: "🕶️ 飞行员墨镜" },
];

const GEAR_OPTS: { id: HeroIdentityLook["gear"]; label: string }[] = [
  { id: "none", label: "无背饰" },
  { id: "backpack", label: "🎒 都市双肩包" },
  { id: "tote", label: "👜 轻奢手提包" },
  { id: "hi_vis_vest", label: "🦺 工地反光背心" },
];

function hexCss(n: number): string {
  return `#${n.toString(16).padStart(6, "0")}`;
}

export interface CharacterStudioModalProps {
  value: CharacterCustomization;
  onChange: (next: CharacterCustomization) => void;
  onClose: () => void;
}

export const CharacterStudioModal: React.FC<CharacterStudioModalProps> = ({ value, onChange, onClose }) => {
  const [tab, setTab] = useState<StudioTab>("presets");

  const patch = (p: Partial<CharacterCustomization>) => onChange({ ...value, ...p });

  const renderSlider = (label: string, val: number, min: number, max: number, step: number, onVal: (v: number) => void, display?: string) => (
    <label style={{ display: "block", marginBottom: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4, color: "#cbd5e1" }}>
        <span>{label}</span>
        <b style={{ color: "#38bdf8" }}>{display ?? `${Math.round(val * 100)}%`}</b>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={val}
        onChange={(e) => onVal(parseFloat(e.target.value))}
        style={{ width: "100%", accentColor: "#38bdf8", cursor: "pointer" }}
      />
    </label>
  );

  const renderSwatches = (label: string, colors: number[], current: number, onPick: (c: number) => void) => (
    <div style={{ marginBottom: 12 }}>
      <div style={{ fontSize: 12, color: "#cbd5e1", marginBottom: 6 }}>{label}</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
        {colors.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => onPick(c)}
            style={{
              width: 26,
              height: 26,
              borderRadius: 999,
              background: hexCss(c),
              border: current === c ? "2.5px solid #38bdf8" : "1.5px solid rgba(255,255,255,0.28)",
              cursor: "pointer",
              boxShadow: current === c ? "0 0 0 2px rgba(56,189,248,0.35)" : "none",
            }}
          />
        ))}
      </div>
    </div>
  );

  const randomize = () => {
    const pick = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)]!;
    const gender = Math.random() > 0.5 ? "male" : "female";
    onChange({
      ...value,
      gender,
      variant: gender === "female" ? "athletic_man" : Math.random() > 0.45 ? "hero_exec" : "npc_boss",
      height: Number((0.92 + Math.random() * 0.18).toFixed(2)),
      shoulderWidth: Number((0.92 + Math.random() * 0.18).toFixed(2)),
      bodyBuild: Number((0.9 + Math.random() * 0.2).toFixed(2)),
      skinTone: pick(SKIN_SWATCHES),
      hairStyle: pick(HAIR_STYLES).id,
      hairColor: pick(HAIR_SWATCHES),
      eyeSize: Number((0.3 + Math.random() * 0.5).toFixed(2)),
      eyeSpacing: Number((0.3 + Math.random() * 0.4).toFixed(2)),
      eyeColor: pick(EYE_SWATCHES),
      earSize: Number((0.35 + Math.random() * 0.35).toFixed(2)),
      noseLength: Number((0.35 + Math.random() * 0.35).toFixed(2)),
      noseWidth: Number((0.35 + Math.random() * 0.35).toFixed(2)),
      mouthWidth: Number((0.35 + Math.random() * 0.35).toFixed(2)),
      mouthSmile: Number((0.15 + Math.random() * 0.65).toFixed(2)),
      jawWidth: Number((0.35 + Math.random() * 0.35).toFixed(2)),
      shirtColor: pick(CLOTH_SWATCHES),
      pantsColor: pick(CLOTH_SWATCHES),
      headgear: pick(HEADGEAR_OPTS).id,
      eyewear: pick(EYEWEAR_OPTS).id,
      gear: pick(GEAR_OPTS).id,
    });
  };

  return (
    <div
      style={{
        position: "fixed",
        top: 56,
        right: 14,
        bottom: 16,
        zIndex: 96,
        width: "min(395px, 92vw)",
        borderRadius: 18,
        background: "linear-gradient(180deg, rgba(14,20,32,0.93), rgba(10,14,24,0.96))",
        border: "1px solid rgba(56,189,248,0.38)",
        boxShadow: "0 20px 56px rgba(0,0,0,0.52)",
        backdropFilter: "blur(14px)",
        color: "#f1f5f9",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        fontFamily: "system-ui, -apple-system, 'PingFang SC', sans-serif",
      }}
    >
      {/* Header */}
      <div style={{ padding: "14px 16px 10px", borderBottom: "1px solid rgba(148,163,184,0.18)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ fontSize: 16, fontWeight: 800 }}>🎨 人物造型工坊（实时 3D 捏脸换装）</div>
          <button
            type="button"
            onClick={onClose}
            style={{ background: "rgba(255,255,255,0.1)", color: "#fff", border: "none", borderRadius: 8, padding: "4px 10px", cursor: "pointer", fontWeight: 700, fontSize: 12 }}
          >
            ✕ 完成
          </button>
        </div>
        <div style={{ fontSize: 11.5, color: "rgba(203,213,225,0.75)", marginTop: 3 }}>
          右侧实时微调，左侧 3D 主角即时生效 · 自动保存至本地档案
        </div>

        {/* Tabs */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6, marginTop: 10 }}>
          {([
            ["presets", "✨ 套件"],
            ["face", "😊 捏脸"],
            ["body", "🧍 身材发型"],
            ["wardrobe", "👔 换装"],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              style={{
                padding: "6px 4px",
                borderRadius: 9,
                border: tab === id ? "1px solid #38bdf8" : "1px solid rgba(148,163,184,0.22)",
                background: tab === id ? "rgba(14,165,233,0.26)" : "rgba(30,41,59,0.55)",
                color: tab === id ? "#e0f2fe" : "#cbd5e1",
                fontSize: 12,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Body */}
      <div style={{ flex: 1, overflowY: "auto", padding: "14px 16px" }}>
        {tab === "presets" && (
          <div style={{ display: "grid", gap: 9 }}>
            {GBA_COSTUME_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => patch(preset.patch)}
                style={{
                  textAlign: "left",
                  padding: "10px 12px",
                  borderRadius: 12,
                  border: "1px solid rgba(148,163,184,0.24)",
                  background: "rgba(30,41,59,0.68)",
                  color: "#f8fafc",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <span style={{ fontSize: 24 }}>{preset.emoji}</span>
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 700 }}>{preset.name}</div>
                  <div style={{ fontSize: 11.5, color: "#94a3b8", marginTop: 2 }}>{preset.desc}</div>
                </div>
              </button>
            ))}
          </div>
        )}

        {tab === "face" && (
          <div>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: "#7dd3fc", marginBottom: 8 }}>👁️ 眼部与瞳色</div>
            {renderSlider("眼睛大小（睁大/微眯）", value.eyeSize, 0, 1, 0.02, (v) => patch({ eyeSize: v }))}
            {renderSlider("眼距比例", value.eyeSpacing, 0, 1, 0.02, (v) => patch({ eyeSpacing: v }))}
            {renderSwatches("虹膜颜色", EYE_SWATCHES, value.eyeColor, (c) => patch({ eyeColor: c }))}

            <div style={{ fontSize: 12.5, fontWeight: 700, color: "#7dd3fc", margin: "12px 0 8px" }}>👃 鼻部、耳朵与口颌</div>
            {renderSlider("鼻梁纵深/长度", value.noseLength, 0, 1, 0.02, (v) => patch({ noseLength: v }))}
            {renderSlider("鼻翼宽度", value.noseWidth, 0, 1, 0.02, (v) => patch({ noseWidth: v }))}
            {renderSlider("耳朵大小", value.earSize, 0, 1, 0.02, (v) => patch({ earSize: v }))}
            {renderSlider("嘴唇宽度", value.mouthWidth, 0, 1, 0.02, (v) => patch({ mouthWidth: v }))}
            {renderSlider("嘴角微笑度（ARKit 表情驱动）", value.mouthSmile, 0, 1, 0.02, (v) => patch({ mouthSmile: v }))}
            {renderSlider("下颌/脸型宽度", value.jawWidth, 0, 1, 0.02, (v) => patch({ jawWidth: v }))}
          </div>
        )}

        {tab === "body" && (
          <div>
            <div style={{ fontSize: 12, color: "#cbd5e1", marginBottom: 6 }}>性别与基础高精 3D 骨架</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6, marginBottom: 14 }}>
              {([
                ["male", "hero_exec", "🧑‍💻 都市男主"],
                ["male", "npc_boss", "🤵 精英男主"],
                ["female", "athletic_man", "🏃‍♀️ 活力女主"],
              ] as const).map(([g, v, label]) => {
                const active = value.variant === v;
                return (
                  <button
                    key={v}
                    type="button"
                    onClick={() => patch({ gender: g, variant: v })}
                    style={{
                      padding: "7px 4px",
                      borderRadius: 9,
                      border: active ? "1.5px solid #38bdf8" : "1px solid rgba(148,163,184,0.24)",
                      background: active ? "rgba(14,165,233,0.28)" : "rgba(30,41,59,0.65)",
                      color: "#fff",
                      fontSize: 11.5,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {renderSlider("身高", value.height, 0.88, 1.16, 0.01, (v) => patch({ height: v }), `${Math.round(vToCm(value.height))} cm`)}
            {renderSlider("肩宽比例", value.shoulderWidth, 0.86, 1.18, 0.01, (v) => patch({ shoulderWidth: v }))}
            {renderSlider("体型（清瘦 ↔ 健硕）", value.bodyBuild, 0.85, 1.2, 0.01, (v) => patch({ bodyBuild: v }))}
            {renderSwatches("肤色", SKIN_SWATCHES, value.skinTone, (c) => patch({ skinTone: c }))}

            <div style={{ fontSize: 12, color: "#cbd5e1", marginBottom: 6 }}>发型款式</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
              {HAIR_STYLES.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => patch({ hairStyle: h.id })}
                  style={{
                    padding: "5px 10px",
                    borderRadius: 8,
                    border: value.hairStyle === h.id ? "1.5px solid #38bdf8" : "1px solid rgba(148,163,184,0.25)",
                    background: value.hairStyle === h.id ? "rgba(14,165,233,0.25)" : "rgba(30,41,59,0.65)",
                    color: "#f1f5f9",
                    fontSize: 12,
                    cursor: "pointer",
                  }}
                >
                  {h.label}
                </button>
              ))}
            </div>
            {renderSwatches("发色", HAIR_SWATCHES, value.hairColor, (c) => patch({ hairColor: c }))}
          </div>
        )}

        {tab === "wardrobe" && (
          <div>
            {renderSwatches("上衣主色调", CLOTH_SWATCHES, value.shirtColor, (c) => patch({ shirtColor: c }))}
            {renderSwatches("裤装/下装色调", CLOTH_SWATCHES, value.pantsColor, (c) => patch({ pantsColor: c }))}

            <div style={{ fontSize: 12, color: "#cbd5e1", marginBottom: 6 }}>头饰 / 帽饰 / 头盔</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
              {HEADGEAR_OPTS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => patch({ headgear: opt.id })}
                  style={{
                    padding: "5px 9px",
                    borderRadius: 8,
                    border: value.headgear === opt.id ? "1.5px solid #38bdf8" : "1px solid rgba(148,163,184,0.25)",
                    background: value.headgear === opt.id ? "rgba(14,165,233,0.25)" : "rgba(30,41,59,0.65)",
                    color: "#f1f5f9",
                    fontSize: 11.5,
                    cursor: "pointer",
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div style={{ fontSize: 12, color: "#cbd5e1", marginBottom: 6 }}>眼镜配饰</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
              {EYEWEAR_OPTS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => patch({ eyewear: opt.id })}
                  style={{
                    padding: "5px 9px",
                    borderRadius: 8,
                    border: value.eyewear === opt.id ? "1.5px solid #38bdf8" : "1px solid rgba(148,163,184,0.25)",
                    background: value.eyewear === opt.id ? "rgba(14,165,233,0.25)" : "rgba(30,41,59,0.65)",
                    color: "#f1f5f9",
                    fontSize: 11.5,
                    cursor: "pointer",
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div style={{ fontSize: 12, color: "#cbd5e1", marginBottom: 6 }}>背饰 / 装备</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {GEAR_OPTS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => patch({ gear: opt.id })}
                  style={{
                    padding: "5px 9px",
                    borderRadius: 8,
                    border: value.gear === opt.id ? "1.5px solid #38bdf8" : "1px solid rgba(148,163,184,0.25)",
                    background: value.gear === opt.id ? "rgba(14,165,233,0.25)" : "rgba(30,41,59,0.65)",
                    color: "#f1f5f9",
                    fontSize: 11.5,
                    cursor: "pointer",
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div style={{ padding: "10px 16px", borderTop: "1px solid rgba(148,163,184,0.18)", display: "flex", gap: 8 }}>
        <button
          type="button"
          onClick={randomize}
          style={{
            flex: 1,
            padding: "8px 10px",
            borderRadius: 10,
            border: "1px solid rgba(56,189,248,0.45)",
            background: "rgba(14,165,233,0.22)",
            color: "#e0f2fe",
            fontSize: 12.5,
            fontWeight: 700,
            cursor: "pointer",
          }}
        >
          🎲 随机生成造型
        </button>
        <button
          type="button"
          onClick={() => onChange({ ...DEFAULT_CHARACTER_CUSTOMIZATION })}
          style={{
            padding: "8px 12px",
            borderRadius: 10,
            border: "1px solid rgba(148,163,184,0.3)",
            background: "rgba(51,65,85,0.65)",
            color: "#cbd5e1",
            fontSize: 12.5,
            fontWeight: 700,
            cursor: "pointer",
          }}
        >
          ↺ 重置默认
        </button>
      </div>
    </div>
  );
};

function vToCm(scale: number): number {
  return 175 * scale;
}
