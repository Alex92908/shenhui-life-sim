import React, { useState } from "react";
import {
  BASE_FACE_PRESETS,
  BASE_HEAD_PRESETS,
  DEFAULT_CHARACTER_CUSTOMIZATION,
  GBA_COSTUME_PRESETS,
  GBA_HOMETOWNS,
  type CharacterCustomization,
  type PlayerProfile,
} from "../gameplay/characterStudio";
import { GBA_LIFE_PATHS } from "../gameplay/gbaUrbanLife";
import type { HeroIdentityLook } from "../gameplay/heroIdentityLooks";

type StudioTab = "profile" | "presets" | "face" | "body" | "wardrobe";

const RANDOM_NAMES = ["林逸飞", "陈嘉琪", "周子轩", "梁婉清", "陆明宇", "苏知微", "何俊豪", "沈星遥", "许泽楷", "叶舒桐"];
const RANDOM_BIOS = [
  "从前海到维港，把大湾区每一座城都走成风景。",
  "白天写代码/搞事业，晚上去海边吹风喝糖水。",
  "热爱低空飞行、户外露营与湾区美食探店。",
  "在十一城之间寻找属于自己的高光人生。",
];

const SKIN_SWATCHES = [0xf7d8c0, 0xeac09f, 0xdca984, 0xc68e66, 0x9c6b49, 0x6f472f];
const HAIR_SWATCHES = [0x141416, 0x2b1d14, 0x5c3a21, 0xa16207, 0xd1d5db, 0x38bdf8, 0xf472b6, 0x991b1b];
const EYE_SWATCHES = [0x2b1d12, 0x1e293b, 0x0369a1, 0x15803d, 0x7c2d12, 0x6d28d9];
const CLOTH_SWATCHES = [
  0x1e293b, 0x0f172a, 0xf8fafc, 0x0284c7, 0x0f766e, 0xe11d48, 0xb45309, 0xfacc15, 0x4f46e5, 0x334155,
];

const HAIR_STYLES: { id: CharacterCustomization["hairStyle"]; label: string }[] = [
  { id: "default", label: "原生发型" },
  { id: "curls", label: "韩系碎发" },
  { id: "ponytail", label: "微卷中长" },
  { id: "bun", label: "优雅盘发" },
  { id: "long", label: "气质长直发" },
];

const HEADGEAR_OPTS: { id: HeroIdentityLook["headgear"]; label: string }[] = [
  { id: "none", label: "无帽饰" },
  { id: "baseball_cap", label: "🧢 棒球帽" },
  { id: "bucket_hat", label: "👒 渔夫帽" },
  { id: "headphones", label: "🎧 降噪耳机" },
  { id: "hard_hat", label: "👷 工地安全帽" },
  { id: "helmet_yellow", label: "🛵 黄色头盔" },
  { id: "helmet_blue", label: "🛵 疾风蓝头盔" },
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
  profile: PlayerProfile;
  onProfileChange: (next: PlayerProfile) => void;
  activeLifePathId: string;
  onSelectLifePath: (id: string) => void;
  mode?: "create" | "profile";
  onCompleteCreate?: () => void;
  onClose: () => void;
}

export const CharacterStudioModal = React.memo<CharacterStudioModalProps>(({
  value,
  onChange,
  profile,
  onProfileChange,
  activeLifePathId,
  onSelectLifePath,
  mode = "profile",
  onCompleteCreate,
  onClose,
}) => {
  const [tab, setTab] = useState<StudioTab>("profile");

  const patch = (p: Partial<CharacterCustomization>) => onChange({ ...value, ...p });
  const patchProfile = (p: Partial<PlayerProfile>) => onProfileChange({ ...profile, ...p });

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
      variant: gender === "female"
        ? pick(["asian_woman_coat", "asian_woman_sweater", "carla_street", "athletic_man"] as const)
        : pick(["hero_exec", "hero_hoodie", "npc_boss"] as const),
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
        background: "linear-gradient(180deg, rgba(12,18,30,0.97), rgba(9,13,22,0.98))",
        border: "1px solid rgba(56,189,248,0.38)",
        boxShadow: "0 12px 32px rgba(0,0,0,0.45)",
        contain: "layout paint style",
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
          <div style={{ fontSize: 15.5, fontWeight: 800 }}>
            {mode === "create" ? "✨ 创建你的湾区角色（3D 实时捏脸）" : "🪪 个人档案与 3D 造型工坊"}
          </div>
          <button
            type="button"
            onClick={mode === "create" ? (onCompleteCreate ?? onClose) : onClose}
            style={{ background: "rgba(255,255,255,0.1)", color: "#fff", border: "none", borderRadius: 8, padding: "4px 10px", cursor: "pointer", fontWeight: 700, fontSize: 12 }}
          >
            {mode === "create" ? "跳过" : "✕ 完成"}
          </button>
        </div>
        <div style={{ fontSize: 11.5, color: "rgba(203,213,225,0.75)", marginTop: 3 }}>
          {mode === "create"
            ? "填写档案、实时捏脸并选择初始身份 · 捏好的脸型与身材在切换职业时永久保留"
            : "修改个人信息实时同步 NPC 称呼 · 捏脸身材永久保留，支持工装/便装一键切换"}
        </div>

        {/* Tabs */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 5, marginTop: 10 }}>
          {([
            ["profile", "🪪 档案"],
            ["presets", "✨ 套装"],
            ["face", "😊 捏脸"],
            ["body", "🧍 身材"],
            ["wardrobe", "👔 换装"],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              style={{
                padding: "6px 3px",
                borderRadius: 9,
                border: tab === id ? "1px solid #38bdf8" : "1px solid rgba(148,163,184,0.22)",
                background: tab === id ? "rgba(14,165,233,0.26)" : "rgba(30,41,59,0.55)",
                color: tab === id ? "#e0f2fe" : "#cbd5e1",
                fontSize: 11.5,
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
        {tab === "profile" && (
          <div style={{ display: "grid", gap: 11 }}>
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 5 }}>
                <span style={{ fontSize: 12, color: "#cbd5e1", fontWeight: 700 }}>姓名 / 湾区昵称（NPC 实时称呼）</span>
                <button
                  type="button"
                  onClick={() =>
                    patchProfile({
                      name: RANDOM_NAMES[Math.floor(Math.random() * RANDOM_NAMES.length)]!,
                      bio: RANDOM_BIOS[Math.floor(Math.random() * RANDOM_BIOS.length)]!,
                    })
                  }
                  style={{ fontSize: 11, padding: "2px 8px", borderRadius: 999, border: "1px solid rgba(56,189,248,0.4)", background: "rgba(14,165,233,0.18)", color: "#7dd3fc", cursor: "pointer" }}
                >
                  🎲 随机昵称
                </button>
              </div>
              <input
                type="text"
                maxLength={12}
                value={profile.name}
                onChange={(e) => patchProfile({ name: e.target.value })}
                placeholder="输入你的名字（如：小文 / 林逸飞）"
                style={{
                  width: "100%",
                  boxSizing: "border-box",
                  padding: "8px 10px",
                  borderRadius: 10,
                  border: "1px solid rgba(148,163,184,0.35)",
                  background: "rgba(15,23,42,0.8)",
                  color: "#fff",
                  fontSize: 13.5,
                  fontWeight: 700,
                }}
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={{ display: "block" }}>
                <div style={{ fontSize: 12, color: "#cbd5e1", marginBottom: 4 }}>年龄（{profile.age} 岁）</div>
                <input
                  type="range"
                  min={18}
                  max={60}
                  step={1}
                  value={profile.age}
                  onChange={(e) => patchProfile({ age: Number(e.target.value) })}
                  style={{ width: "100%", accentColor: "#38bdf8", cursor: "pointer" }}
                />
              </label>
              <label style={{ display: "block" }}>
                <div style={{ fontSize: 12, color: "#cbd5e1", marginBottom: 4 }}>常驻 / 出身城市</div>
                <select
                  value={profile.hometown}
                  onChange={(e) => patchProfile({ hometown: e.target.value })}
                  style={{
                    width: "100%",
                    padding: "6px 8px",
                    borderRadius: 8,
                    border: "1px solid rgba(148,163,184,0.35)",
                    background: "rgba(15,23,42,0.85)",
                    color: "#fff",
                    fontSize: 12.5,
                  }}
                >
                  {GBA_HOMETOWNS.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </label>
            </div>

            <div>
              <div style={{ fontSize: 12, color: "#cbd5e1", marginBottom: 4 }}>个人签名 / 人生宣言</div>
              <input
                type="text"
                maxLength={60}
                value={profile.bio}
                onChange={(e) => patchProfile({ bio: e.target.value })}
                placeholder="写一句你的湾区人生宣言…"
                style={{
                  width: "100%",
                  boxSizing: "border-box",
                  padding: "7px 10px",
                  borderRadius: 9,
                  border: "1px solid rgba(148,163,184,0.3)",
                  background: "rgba(15,23,42,0.75)",
                  color: "#e2e8f0",
                  fontSize: 12,
                }}
              />
            </div>

            <div style={{ padding: "9px 10px", borderRadius: 11, background: "rgba(14,165,233,0.12)", border: "1px solid rgba(56,189,248,0.28)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: "#e0f2fe" }}>👔 着装模式：职业工装联动</div>
                  <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 2 }}>
                    {profile.wearCareerUniform
                      ? "保留你的捏脸与身材，自动匹配当前职业服装与配饰"
                      : "穿着你在「换装/套装」中自定义的日常便装"}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => patchProfile({ wearCareerUniform: !profile.wearCareerUniform })}
                  style={{
                    padding: "5px 10px",
                    borderRadius: 999,
                    border: "1px solid #38bdf8",
                    background: profile.wearCareerUniform ? "#0ea5e9" : "rgba(30,41,59,0.8)",
                    color: "#fff",
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  {profile.wearCareerUniform ? "👔 职业工装" : "🧥 日常便装"}
                </button>
              </div>
            </div>

            <div>
              <div style={{ fontSize: 12, color: "#cbd5e1", fontWeight: 700, marginBottom: 6 }}>💼 当前职业身份（点击即时匹配工装）</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                {GBA_LIFE_PATHS.slice(0, 12).map((lp) => {
                  const active = activeLifePathId === lp.id;
                  return (
                    <button
                      key={lp.id}
                      type="button"
                      onClick={() => onSelectLifePath(lp.id)}
                      style={{
                        textAlign: "left",
                        padding: "7px 8px",
                        borderRadius: 10,
                        border: active ? "1.5px solid #38bdf8" : "1px solid rgba(148,163,184,0.22)",
                        background: active ? "rgba(14,165,233,0.28)" : "rgba(30,41,59,0.62)",
                        color: "#f8fafc",
                        fontSize: 11.5,
                        fontWeight: active ? 700 : 500,
                        cursor: "pointer",
                      }}
                    >
                      <div>{lp.emoji} {lp.title.split(" ")[0]}</div>
                      <div style={{ fontSize: 10, color: "#94a3b8", marginTop: 2 }}>{lp.cityOrigin}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {tab === "presets" && (
          <div style={{ display: "grid", gap: 9 }}>
            {GBA_COSTUME_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() =>
                  // Preserve the user's sculpted face & body proportions (Peacekeeper Elite style)
                  // while switching cleanly to the untouched finished 3D outfit!
                  patch({
                    gender: preset.patch.gender ?? value.gender,
                    variant: preset.patch.variant ?? value.variant,
                    headgear: preset.patch.headgear ?? "none",
                    eyewear: preset.patch.eyewear ?? "none",
                    gear: preset.patch.gear ?? "none",
                    shirtColor: DEFAULT_CHARACTER_CUSTOMIZATION.shirtColor,
                    pantsColor: DEFAULT_CHARACTER_CUSTOMIZATION.pantsColor,
                    shoeColor: DEFAULT_CHARACTER_CUSTOMIZATION.shoeColor,
                  })
                }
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
            {/* Step 1: Base Face / Character Head */}
            <div style={{ fontSize: 12.5, fontWeight: 700, color: "#7dd3fc", marginBottom: 6 }}>① 选择基础脸模（性别与底模）</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6, marginBottom: 14 }}>
              {BASE_HEAD_PRESETS.map((headOpt) => {
                const isSameChineseHero =
                  headOpt.id === "cn_hero" &&
                  (value.variant === "hero_exec" || value.variant === "hero_hoodie" || value.variant === "npc_boss");
                const active = isSameChineseHero || value.variant === headOpt.variant;
                return (
                  <button
                    key={headOpt.id}
                    type="button"
                    onClick={() =>
                      patch({
                        gender: headOpt.gender,
                        // If user already wears a Chinese hero outfit (hoodie/suit/moto), keep their outfit!
                        variant: isSameChineseHero ? value.variant : headOpt.variant,
                        hairStyle: "default",
                      })
                    }
                    style={{
                      padding: "7px 5px",
                      borderRadius: 9,
                      border: active ? "1.5px solid #38bdf8" : "1px solid rgba(148,163,184,0.24)",
                      background: active ? "rgba(14,165,233,0.26)" : "rgba(30,41,59,0.65)",
                      color: "#fff",
                      cursor: "pointer",
                      textAlign: "center",
                    }}
                  >
                    <div style={{ fontSize: 12, fontWeight: 700 }}>{headOpt.emoji} {headOpt.label}</div>
                    <div style={{ fontSize: 10, color: "#94a3b8", marginTop: 2 }}>{headOpt.sub}</div>
                  </button>
                );
              })}
            </div>

            {/* Step 2: Base Face Shape Presets */}
            <div style={{ fontSize: 12.5, fontWeight: 700, color: "#7dd3fc", marginBottom: 6 }}>② 选择基础脸型（选好后再微调五官）</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6, marginBottom: 14 }}>
              {BASE_FACE_PRESETS.map((fp) => {
                const active = (value.facePresetId ?? "balanced") === fp.id;
                return (
                  <button
                    key={fp.id}
                    type="button"
                    onClick={() => patch({ facePresetId: fp.id, ...fp.patch })}
                    style={{
                      padding: "7px 5px",
                      borderRadius: 9,
                      border: active ? "1.5px solid #38bdf8" : "1px solid rgba(148,163,184,0.24)",
                      background: active ? "rgba(14,165,233,0.26)" : "rgba(30,41,59,0.65)",
                      color: "#f8fafc",
                      cursor: "pointer",
                      textAlign: "center",
                    }}
                  >
                    <div style={{ fontSize: 11.5, fontWeight: 700 }}>{fp.label}</div>
                    <div style={{ fontSize: 9.5, color: "#94a3b8", marginTop: 2 }}>{fp.desc}</div>
                  </button>
                );
              })}
            </div>

            {/* Step 3: Hairstyle, Hair Color & Skin Tone */}
            <div style={{ fontSize: 12.5, fontWeight: 700, color: "#7dd3fc", marginBottom: 6 }}>③ 发型、发色与肤色</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
              {HAIR_STYLES.map((h) => {
                const active = (value.hairStyle === "cropped" ? "default" : value.hairStyle) === h.id;
                return (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => patch({ hairStyle: h.id })}
                    style={{
                      padding: "5px 10px",
                      borderRadius: 8,
                      border: active ? "1.5px solid #38bdf8" : "1px solid rgba(148,163,184,0.25)",
                      background: active ? "rgba(14,165,233,0.25)" : "rgba(30,41,59,0.65)",
                      color: "#f1f5f9",
                      fontSize: 12,
                      fontWeight: active ? 700 : 500,
                      cursor: "pointer",
                    }}
                  >
                    {h.label}
                  </button>
                );
              })}
            </div>
            {renderSwatches("发色", HAIR_SWATCHES, value.hairColor, (c) => patch({ hairColor: c }))}
            {renderSwatches("肤色", SKIN_SWATCHES, value.skinTone, (c) => patch({ skinTone: c }))}

            {/* Step 4: Fine Facial Sculpting */}
            <div style={{ fontSize: 12.5, fontWeight: 700, color: "#7dd3fc", margin: "12px 0 8px" }}>④ 五官精细微调（实时叠加）</div>
            {renderSlider("眼睛大小（睁大/微眯）", value.eyeSize, 0, 1, 0.02, (v) => patch({ eyeSize: v }))}
            {renderSlider("眼距比例", value.eyeSpacing, 0, 1, 0.02, (v) => patch({ eyeSpacing: v }))}
            {renderSwatches("虹膜颜色", EYE_SWATCHES, value.eyeColor, (c) => patch({ eyeColor: c }))}
            {renderSlider("鼻梁纵深/长度", value.noseLength, 0, 1, 0.02, (v) => patch({ noseLength: v }))}
            {renderSlider("鼻翼宽度", value.noseWidth, 0, 1, 0.02, (v) => patch({ noseWidth: v }))}
            {renderSlider("嘴唇宽度", value.mouthWidth, 0, 1, 0.02, (v) => patch({ mouthWidth: v }))}
            {renderSlider("嘴角微笑度（ARKit 表情驱动）", value.mouthSmile, 0, 1, 0.02, (v) => patch({ mouthSmile: v }))}
            {renderSlider("下颌/脸型宽度", value.jawWidth, 0, 1, 0.02, (v) => patch({ jawWidth: v }))}
          </div>
        )}

        {tab === "body" && (
          <div>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: "#7dd3fc", marginBottom: 10 }}>🧍 身高与体态比例（换装永久保留）</div>
            {renderSlider("身高", value.height, 0.88, 1.16, 0.01, (v) => patch({ height: v }), `${Math.round(vToCm(value.height))} cm`)}
            {renderSlider("肩宽比例", value.shoulderWidth, 0.86, 1.18, 0.01, (v) => patch({ shoulderWidth: v }))}
            {renderSlider("体型（清瘦 ↔ 健硕）", value.bodyBuild, 0.85, 1.2, 0.01, (v) => patch({ bodyBuild: v }))}
          </div>
        )}

        {tab === "wardrobe" && (
          <div>
            <div style={{ fontSize: 12, color: "#cbd5e1", marginBottom: 6 }}>季节服装与款式（秋冬 / 商务 / 夏装一键切换）</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 6, marginBottom: 12 }}>
              {([
                ["male", "hero_exec", "❄️ 秋冬机车皮衣（男）"],
                ["male", "hero_hoodie", "🧥 春秋卫衣夹克（男）"],
                ["male", "npc_boss", "🤵 商务西装马甲（男）"],
                ["female", "asian_woman_coat", "❄️ 秋冬驼色风衣（女）"],
                ["female", "asian_woman_sweater", "🧶 秋冬高领毛衣（女）"],
                ["female", "athletic_man", "☀️ 夏装运动短袖（女）"],
              ] as const).map(([g, v, label]) => {
                const active = value.variant === v;
                return (
                  <button
                    key={v}
                    type="button"
                    onClick={() => patch({ gender: g, variant: v })}
                    style={{
                      padding: "7px 8px",
                      borderRadius: 9,
                      border: active ? "1.5px solid #38bdf8" : "1px solid rgba(148,163,184,0.25)",
                      background: active ? "rgba(14,165,233,0.22)" : "rgba(30,41,59,0.65)",
                      color: "#f8fafc",
                      fontSize: 11.5,
                      fontWeight: 700,
                      cursor: "pointer",
                      textAlign: "left",
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <span style={{ fontSize: 12, color: "#cbd5e1", fontWeight: 700 }}>🎨 局部配色微调</span>
              <button
                type="button"
                onClick={() =>
                  patch({
                    shirtColor: DEFAULT_CHARACTER_CUSTOMIZATION.shirtColor,
                    pantsColor: DEFAULT_CHARACTER_CUSTOMIZATION.pantsColor,
                    shoeColor: DEFAULT_CHARACTER_CUSTOMIZATION.shoeColor,
                  })
                }
                style={{
                  fontSize: 11,
                  padding: "2px 8px",
                  borderRadius: 999,
                  border: "1px solid rgba(56,189,248,0.4)",
                  background: "rgba(14,165,233,0.16)",
                  color: "#7dd3fc",
                  cursor: "pointer",
                }}
              >
                ↺ 恢复原厂色
              </button>
            </div>
            {renderSwatches("上衣 / 外套配色", CLOTH_SWATCHES, value.shirtColor, (c) => patch({ shirtColor: c }))}
            {renderSwatches("裤装 / 下装配色", CLOTH_SWATCHES, value.pantsColor, (c) => patch({ pantsColor: c }))}
            {renderSwatches("鞋履配色", CLOTH_SWATCHES, value.shoeColor ?? 0x18181b, (c) => patch({ shoeColor: c }))}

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
        {mode === "create" ? (
          <>
            <button
              type="button"
              onClick={randomize}
              style={{
                padding: "9px 12px",
                borderRadius: 10,
                border: "1px solid rgba(56,189,248,0.45)",
                background: "rgba(14,165,233,0.2)",
                color: "#e0f2fe",
                fontSize: 12,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              🎲 随机造型
            </button>
            <button
              type="button"
              onClick={onCompleteCreate ?? onClose}
              style={{
                flex: 1,
                padding: "9px 12px",
                borderRadius: 10,
                border: "none",
                background: "linear-gradient(135deg, #0ea5e9, #2563eb)",
                color: "#fff",
                fontSize: 13,
                fontWeight: 800,
                cursor: "pointer",
                boxShadow: "0 4px 14px rgba(14,165,233,0.4)",
              }}
            >
              ✨ 创建角色进入大湾区
            </button>
          </>
        ) : (
          <>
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
          </>
        )}
      </div>
    </div>
  );
});

function vToCm(scale: number): number {
  return 175 * scale;
}
