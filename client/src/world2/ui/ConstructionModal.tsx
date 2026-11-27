import React from "react";
import type { WorldRegionId } from "../cityData";
import { GBA_11_CITIES, getGba11CompletionSummary } from "../data/gba11CityProjects";
import type { ConstructionKind, ConstructionSiteInfo } from "../render/constructionZones";

const KIND_BADGE: Record<ConstructionKind, { icon: string; label: string; color: string }> = {
  metro_road: { icon: "🚇", label: "修路/地铁", color: "#0284c7" },
  shop_reno: { icon: "🏪", label: "旺铺装修", color: "#0d9488" },
  building_build: { icon: "🏗️", label: "盖房建楼", color: "#2563eb" },
  demolition: { icon: "🚧", label: "旧改拆迁", color: "#dc2626" },
};

export interface ConstructionModalProps {
  regionId: WorldRegionId;
  sites: ConstructionSiteInfo[];
  money: number;
  onClose: () => void;
  onSwitchCity: (targetRegion: WorldRegionId) => void;
  onNavigate: (site: ConstructionSiteInfo) => void;
  onTeleport: (site: ConstructionSiteInfo) => void;
  onInspect: (site: ConstructionSiteInfo) => void;
  onDeliver: (site: ConstructionSiteInfo) => void;
  onInvest: (site: ConstructionSiteInfo) => void;
}

export const ConstructionModal: React.FC<ConstructionModalProps> = ({
  regionId,
  sites,
  money,
  onClose,
  onSwitchCity,
  onNavigate,
  onTeleport,
  onInspect,
  onDeliver,
  onInvest,
}) => {
  const summary = getGba11CompletionSummary();
  const activeCity = GBA_11_CITIES.find((c) => c.id === regionId) ?? GBA_11_CITIES[0]!;
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 95,
        background: "rgba(9,13,20,0.62)",
        backdropFilter: "blur(10px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "min(680px, 95vw)",
          maxHeight: "86vh",
          overflowY: "auto",
          borderRadius: 18,
          background: "linear-gradient(180deg, rgba(16,22,34,0.97), rgba(11,15,24,0.98))",
          border: "1px solid rgba(250,204,21,0.35)",
          boxShadow: "0 24px 64px rgba(0,0,0,0.55)",
          color: "#f1f5f9",
          padding: "18px 20px",
          fontFamily: "system-ui, -apple-system, 'PingFang SC', sans-serif",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <div>
            <div style={{ fontSize: 18, fontWeight: 800, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span>🏗️ 大湾区 11 城施工队 & 旧改拆迁总控</span>
              <span style={{ fontSize: 11.5, padding: "2px 8px", borderRadius: 99, background: "rgba(250,204,21,0.18)", color: "#fde047" }}>
                {summary.contractorRank} · {summary.totalCompleted}/{summary.totalProjects} 项竣工
              </span>
            </div>
            <div style={{ fontSize: 12, color: "rgba(226,232,240,0.72)", marginTop: 3 }}>
              当前城市：<b style={{ color: "#38bdf8" }}>{activeCity.name}（{activeCity.tag}）</b> · 点击下方任意城市可一键跨城巡检与承包基建
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: "rgba(255,255,255,0.1)",
              color: "#fff",
              border: "none",
              borderRadius: 10,
              padding: "6px 12px",
              cursor: "pointer",
              fontWeight: 700,
              whiteSpace: "nowrap",
            }}
          >
            ✕ 关闭
          </button>
        </div>

        {/* 11-City Quick Dispatch Bar */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
          {GBA_11_CITIES.map((city) => {
            const stat = summary.byCity[city.id];
            const isCurrent = city.id === regionId;
            return (
              <button
                key={city.id}
                type="button"
                onClick={() => {
                  if (!isCurrent) onSwitchCity(city.id);
                }}
                style={{
                  padding: "4px 9px",
                  borderRadius: 999,
                  border: isCurrent ? "1.5px solid #38bdf8" : "1px solid rgba(148,163,184,0.28)",
                  background: isCurrent ? "rgba(14,165,233,0.28)" : "rgba(30,41,59,0.65)",
                  color: isCurrent ? "#e0f2fe" : "#cbd5e1",
                  fontSize: 11.5,
                  fontWeight: isCurrent ? 800 : 600,
                  cursor: isCurrent ? "default" : "pointer",
                }}
              >
                {city.name} {stat.done}/{stat.total}
              </button>
            );
          })}
        </div>

        <div style={{ display: "grid", gap: 10 }}>
          {sites.map((site) => {
            const badge = KIND_BADGE[site.kind];
            const done = site.progress >= 100;
            return (
              <div
                key={site.id}
                style={{
                  borderRadius: 14,
                  padding: "12px 14px",
                  background: "rgba(30,41,59,0.72)",
                  border: `1px solid ${done ? "rgba(34,197,94,0.45)" : "rgba(148,163,184,0.22)"}`,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          padding: "2px 7px",
                          borderRadius: 6,
                          background: badge.color,
                          color: "#fff",
                        }}
                      >
                        {badge.icon} {badge.label}
                      </span>
                      <span style={{ fontSize: 14.5, fontWeight: 700 }}>{site.name}</span>
                      <span style={{ fontSize: 11.5, color: "#94a3b8" }}>距你 {site.distanceM}m</span>
                    </div>
                    <div style={{ fontSize: 12, color: "rgba(203,213,225,0.8)", marginTop: 4 }}>
                      {site.subtitle} · 当前阶段：<b style={{ color: "#38bdf8" }}>{site.stageLabel}</b>
                    </div>
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: done ? "#4ade80" : "#facc15", whiteSpace: "nowrap" }}>
                    {site.progress}%
                  </div>
                </div>

                {/* Progress bar */}
                <div style={{ height: 6, borderRadius: 99, background: "rgba(15,23,42,0.8)", margin: "8px 0 10px", overflow: "hidden" }}>
                  <div
                    style={{
                      height: "100%",
                      width: `${site.progress}%`,
                      background: done ? "linear-gradient(90deg,#22c55e,#4ade80)" : "linear-gradient(90deg,#f59e0b,#facc15)",
                      transition: "width 0.35s ease",
                    }}
                  />
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  <button
                    type="button"
                    onClick={() => onTeleport(site)}
                    style={{
                      padding: "5px 10px",
                      borderRadius: 8,
                      border: "1px solid rgba(56,189,248,0.45)",
                      background: "rgba(14,165,233,0.22)",
                      color: "#e0f2fe",
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    ⚡ 直达现场围观
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate(site)}
                    style={{
                      padding: "5px 10px",
                      borderRadius: 8,
                      border: "1px solid rgba(148,163,184,0.35)",
                      background: "rgba(51,65,85,0.7)",
                      color: "#f1f5f9",
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    📍 导航前往
                  </button>
                  {!done && (
                    <>
                      <button
                        type="button"
                        onClick={() => onInspect(site)}
                        style={{
                          padding: "5px 10px",
                          borderRadius: 8,
                          border: "1px solid rgba(250,204,21,0.45)",
                          background: "rgba(234,179,8,0.22)",
                          color: "#fef08a",
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        👷 安全巡检 (+15% · ¥680)
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeliver(site)}
                        style={{
                          padding: "5px 10px",
                          borderRadius: 8,
                          border: "1px solid rgba(34,197,94,0.45)",
                          background: "rgba(22,163,74,0.22)",
                          color: "#bbf7d0",
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        🚛 调运建材 (+25% · ¥1,280)
                      </button>
                      <button
                        type="button"
                        disabled={site.invested || money < 3000}
                        onClick={() => onInvest(site)}
                        style={{
                          padding: "5px 10px",
                          borderRadius: 8,
                          border: "1px solid rgba(168,85,247,0.45)",
                          background: site.invested ? "rgba(126,34,206,0.35)" : "rgba(147,51,234,0.24)",
                          color: site.invested ? "#e9d5ff" : "#f3e8ff",
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: site.invested || money < 3000 ? "not-allowed" : "pointer",
                          opacity: !site.invested && money < 3000 ? 0.5 : 1,
                        }}
                      >
                        {site.invested ? "✅ 已入股 (竣工返 ¥4,800)" : "💰 入股 ¥3,000 (竣工返 ¥4,800)"}
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
