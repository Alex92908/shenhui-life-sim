import { useState } from "react";
import {
  AVIATION_SPORT_CATALOG,
  type AviationSportCategory,
  type AviationSportMode,
} from "../render/aviationAndSports";

interface AviationSportsModalProps {
  activeMode: AviationSportMode;
  onStart: (mode: Exclude<AviationSportMode, "none">) => Promise<boolean>;
  onStop: () => void;
  onCruise?: () => void;
  onClose: () => void;
}

export const GARAGE_ACTIVITIES = [
  ["airplane", "✈️ 客机"], ["helicopter", "🚁 直升机"], ["flying_car", "🛸 飞行汽车"],
  ["hot_air_balloon", "🎈 热气球"], ["paraglider", "🪂 滑翔伞"], ["skateboard", "🛹 滑板"],
  ["roller_skates", "🛼 轮滑"], ["surfing", "🏄 冲浪板"], ["kayak", "🛶 皮划艇"], ["skiing", "⛷️ 滑雪板"],
] as const satisfies ReadonlyArray<readonly [Exclude<AviationSportMode, "none">, string]>;

const HALL_ACTIVITIES = AVIATION_SPORT_CATALOG.filter((item) => !GARAGE_ACTIVITIES.some(([id]) => id === item.id));
const TABS: ReadonlyArray<{ id: AviationSportCategory; label: string }> = [
  { id: "aviation", label: "🎮 低空航拍" },
  { id: "action", label: "🚴 骑行" },
  { id: "sports", label: "⚽ 球类对抗" },
  { id: "outdoor", label: "🏕️ 户外与海洋" },
];

export function AviationSportsModal({
  activeMode,
  onStart,
  onStop,
  onCruise,
  onClose,
}: AviationSportsModalProps) {
  const [tab, setTab] = useState<AviationSportCategory>("aviation");
  const [starting, setStarting] = useState(false);
  const items = HALL_ACTIVITIES.filter((item) => item.category === tab);

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 135,
        background: "rgba(2, 6, 23, 0.72)",
        backdropFilter: "blur(8px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: "min(760px, 94vw)",
          maxHeight: "86vh",
          overflowY: "auto",
          borderRadius: 20,
          background: "linear-gradient(155deg, rgba(15,23,42,0.97), rgba(30,41,59,0.95))",
          border: "1px solid rgba(56,189,248,0.42)",
          boxShadow: "0 24px 64px rgba(0,0,0,0.65)",
          color: "#f8fafc",
          padding: "20px 22px",
          fontFamily: "system-ui, -apple-system, 'PingFang SC', sans-serif",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <div>
            <div style={{ fontSize: 18, fontWeight: 900, letterSpacing: 0.4 }}>
              飞行·运动
            </div>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            {onCruise && <button type="button" onClick={onCruise}
              style={{ border: "1px solid #38bdf8", borderRadius: 9, padding: "6px 10px", color: "#fff", background: "#075985", cursor: "pointer" }}>
              深圳湾游轮
            </button>}
            {activeMode !== "none" && (
              <button
                type="button"
                onClick={() => {
                  onStop();
                  onClose();
                }}
                style={{
                  padding: "6px 12px",
                  borderRadius: 999,
                  border: "none",
                  background: "#ef4444",
                  color: "#fff",
                  fontWeight: 800,
                  fontSize: 12,
                  cursor: "pointer",
                }}
              >
                ⏹️ 结束当前项目
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: "6px 11px",
                borderRadius: 999,
                border: "1px solid rgba(255,255,255,0.2)",
                background: "rgba(255,255,255,0.08)",
                color: "#fff",
                fontWeight: 800,
                cursor: "pointer",
              }}
            >
              ✕
            </button>
          </div>
        </div>

        <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
          {TABS.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                style={{
                  padding: "7px 14px",
                  borderRadius: 999,
                  border: active ? "1.5px solid #38bdf8" : "1px solid rgba(255,255,255,0.16)",
                  background: active ? "rgba(14,165,233,0.28)" : "rgba(15,23,42,0.65)",
                  color: active ? "#e0f2fe" : "#cbd5e1",
                  fontWeight: 800,
                  fontSize: 13,
                  cursor: "pointer",
                }}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 310px), 1fr))",
            gap: 12,
            marginTop: 16,
          }}
        >
          {items.map((item) => {
            const isRunning = activeMode === item.id;
            return (
              <div
                key={item.id}
                style={{
                  borderRadius: 15,
                  padding: "14px 15px",
                  background: isRunning
                    ? "linear-gradient(145deg, rgba(14,165,233,0.22), rgba(15,23,42,0.88))"
                    : "rgba(15,23,42,0.72)",
                  border: `1.5px solid ${isRunning ? "#38bdf8" : "rgba(148,163,184,0.25)"}`,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: 10,
                }}
              >
                <div>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <span style={{ fontSize: 15, fontWeight: 900, color: "#f8fafc" }}>
                      {item.emoji} {item.name}
                    </span>
                    {isRunning && (
                      <span
                        style={{
                          fontSize: 10.5,
                          fontWeight: 800,
                          padding: "2px 7px",
                          borderRadius: 999,
                          background: "#0284c7",
                          color: "#fff",
                        }}
                      >
                        进行中
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 12, color: "#cbd5e1", marginTop: 6, lineHeight: 1.5 }}>
                    {item.tagline}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={starting}
                  onClick={async () => {
                    setStarting(true);
                    try {
                      if (await onStart(item.id)) onClose();
                    } finally {
                      setStarting(false);
                    }
                  }}
                  style={{
                    width: "100%",
                    padding: "8px 12px",
                    borderRadius: 10,
                    border: "none",
                    background: item.accent,
                    color: "#fff",
                    fontWeight: 900,
                    fontSize: 13,
                    cursor: "pointer",
                    boxShadow: "0 4px 14px rgba(0,0,0,0.3)",
                  }}
                >
                  {isRunning ? "🔄 重新开始" : `🚀 立即体验 · ${item.emoji}`}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
