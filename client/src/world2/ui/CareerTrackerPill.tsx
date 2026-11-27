import React from "react";
import type { CareerChapterState } from "../gameplay/careerStoryLoop";

export interface CareerTrackerPillProps {
  state: CareerChapterState;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onGuideToObjective: () => void;
}

export const CareerTrackerPill: React.FC<CareerTrackerPillProps> = ({
  state,
  collapsed,
  onToggleCollapse,
  onGuideToObjective,
}) => {
  const cur = state.currentMilestone;
  if (collapsed) {
    return (
      <button
        type="button"
        onClick={onToggleCollapse}
        title="展开湾区人生主线目标"
        style={{
          position: "absolute",
          left: 12,
          top: 56,
          zIndex: 32,
          height: 30,
          padding: "0 10px",
          borderRadius: 999,
          border: "1px solid rgba(251,191,36,0.4)",
          background: "rgba(10, 16, 26, 0.78)",
          color: "#fde68a",
          fontSize: 11,
          fontWeight: 800,
          cursor: "pointer",
          backdropFilter: "blur(10px)",
          boxShadow: "0 4px 12px rgba(0,0,0,0.24)",
        }}
      >
        🎯 主线 ({state.completedCount}/{state.totalCount}) ▾
      </button>
    );
  }

  return (
    <div
      style={{
        position: "absolute",
        left: 12,
        top: 56,
        zIndex: 32,
        width: 248,
        maxWidth: "calc(100vw - 24px)",
        padding: "8px 10px",
        borderRadius: 12,
        border: "1px solid rgba(251,191,36,0.34)",
        background: "rgba(10, 16, 26, 0.80)",
        color: "#f8fafc",
        backdropFilter: "blur(12px)",
        boxShadow: "0 8px 20px rgba(0,0,0,0.28)",
        pointerEvents: "auto",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, marginBottom: 4 }}>
        <span style={{ fontSize: 11, fontWeight: 900, color: "#fde68a" }}>
          🎯 湾区人生 · 第 {Math.min(state.completedCount + 1, state.totalCount)}/{state.totalCount} 章
        </span>
        <button
          type="button"
          aria-label="收起主线目标"
          onClick={onToggleCollapse}
          style={{ border: "none", background: "transparent", color: "#94a3b8", fontSize: 11, fontWeight: 800, cursor: "pointer", padding: "0 2px" }}
        >
          收起 ▴
        </button>
      </div>
      {cur ? (
        <>
          <div style={{ fontSize: 12, fontWeight: 800, color: "#ffffff", marginBottom: 2 }}>
            {cur.icon} {cur.title}
          </div>
          <div style={{ fontSize: 11, color: "#cbd5e1", lineHeight: 1.35, marginBottom: 6 }}>
            {cur.desc}
          </div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
            <span style={{ fontSize: 10, fontWeight: 800, color: "#4ade80" }}>
              奖励 ¥{cur.rewardYuan} · {cur.progressText}
            </span>
            <button
              type="button"
              onClick={onGuideToObjective}
              style={{
                padding: "3px 8px",
                borderRadius: 999,
                border: "1px solid rgba(56,189,248,0.45)",
                background: "rgba(14,165,233,0.2)",
                color: "#7dd3fc",
                fontSize: 10,
                fontWeight: 800,
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              📍 指引
            </button>
          </div>
        </>
      ) : (
        <div style={{ fontSize: 11, color: "#86efac", fontWeight: 700 }}>
          🌟 恭喜通关全部湾区主线！已解锁「湾区杰出市民」称号。
        </div>
      )}
    </div>
  );
};
