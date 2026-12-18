import React, { useState } from "react";
import {
  GBA_BUSINESSES,
  GBA_CAREERS,
  GBA_CITY_ECONOMIES,
  GBA_CONTACTS,
  GBA_CORE_LOOPS,
  GBA_SKILL_LABELS,
  GBA_SUPPLY_CHAINS,
  type GbaCityCode,
  type GbaLifeActionResult,
  type GbaLifeEngine,
  type GbaLoopId,
  type GbaPlayMode,
  type GbaSkillId,
} from "../gameplay/gbaLifeEngine";

import type { ZhuyahomeShowcaseId } from "../data/zhuyahomeShowcases";

type HubTab = "loops" | "careers" | "chain" | "business" | "cities";

export interface GbaLifeSystemModalProps {
  engine: GbaLifeEngine;
  currentCity: GbaCityCode;
  currentDay: number;
  money: number;
  energy: number;
  onApplyResult: (res: GbaLifeActionResult) => void;
  onTravelCity: (city: GbaCityCode) => void;
  onEnterShowcase: (showcaseId: ZhuyahomeShowcaseId) => void;
  onClose: () => void;
}

const MODE_OPTIONS: Array<{ id: GbaPlayMode; label: string; desc: string }> = [
  { id: "real_life", label: "真实人生", desc: "标准生存与经济节奏" },
  { id: "sandbox", label: "自由沙盒", desc: "低精力消耗 · 自由畅玩" },
  { id: "career_challenge", label: "职业挑战", desc: "职场与商贸收益 +15%" },
];

export const GbaLifeSystemModal: React.FC<GbaLifeSystemModalProps> = ({
  engine,
  currentCity,
  currentDay,
  money,
  energy,
  onApplyResult,
  onTravelCity,
  onEnterShowcase,
  onClose,
}) => {
  const [tab, setTab] = useState<HubTab>("loops");
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [, setTick] = useState(0);

  const snap = engine.snapshot();
  const evt = engine.getCurrentEvent();
  const cityInfo = GBA_CITY_ECONOMIES.find((c) => c.id === currentCity) ?? GBA_CITY_ECONOMIES[0]!;

  const run = (res: GbaLifeActionResult) => {
    setFeedback({ ok: res.ok, text: res.toast });
    onApplyResult(res);
    setTick((t) => t + 1);
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9200,
        background: "rgba(6, 12, 24, 0.76)",
        backdropFilter: "blur(10px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
        color: "#f8fafc",
        fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "min(1060px, 96vw)",
          maxHeight: "90vh",
          display: "flex",
          flexDirection: "column",
          borderRadius: 18,
          background: "linear-gradient(155deg, rgba(15,23,42,0.97), rgba(10,18,34,0.98))",
          border: "1px solid rgba(56,189,248,0.28)",
          boxShadow: "0 24px 70px rgba(0,0,0,0.62)",
          overflow: "hidden",
        }}
      >
        {/* Top Header */}
        <div
          style={{
            padding: "14px 20px",
            borderBottom: "1px solid rgba(148,163,184,0.18)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div>
            <div style={{ fontSize: 17, fontWeight: 800, letterSpacing: 0.3, display: "flex", alignItems: "center", gap: 8 }}>
              <span>🌐 湾区人生 · 11城全景玩法中枢</span>
              <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 999, background: "rgba(56,189,248,0.18)", color: "#7dd3fc" }}>
                {cityInfo.emoji} 当前：{cityInfo.name} · 第 {currentDay} 天
              </span>
            </div>
            <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 3 }}>
              余额 <b style={{ color: "#fbbf24" }}>¥{Math.round(money).toLocaleString()}</b> · 精力 <b style={{ color: "#34d399" }}>{Math.round(energy)}/100</b> · 累计创收 ¥{Math.round(snap.totalLifetimeEarned).toLocaleString()} · 粉丝 {snap.creativeFollowers}
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            {MODE_OPTIONS.map((m) => {
              const active = snap.mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  title={m.desc}
                  onClick={() => run(engine.setPlayMode(m.id))}
                  style={{
                    padding: "5px 10px",
                    borderRadius: 999,
                    border: active ? "1px solid #38bdf8" : "1px solid rgba(148,163,184,0.25)",
                    background: active ? "rgba(56,189,248,0.22)" : "rgba(30,41,59,0.65)",
                    color: active ? "#e0f2fe" : "#cbd5e1",
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {m.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={onClose}
              style={{
                marginLeft: 6,
                width: 30,
                height: 30,
                borderRadius: 999,
                border: "1px solid rgba(148,163,184,0.3)",
                background: "rgba(30,41,59,0.8)",
                color: "#e2e8f0",
                fontSize: 15,
                cursor: "pointer",
              }}
            >
              ✕
            </button>
          </div>
        </div>

        {/* Live Bay Area Dynamic Event Banner */}
        <div
          style={{
            padding: "8px 20px",
            background: "linear-gradient(90deg, rgba(245,158,11,0.16), rgba(56,189,248,0.12))",
            borderBottom: "1px solid rgba(245,158,11,0.22)",
            fontSize: 12,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <span>
            <b>{evt.emoji} 今日大湾区宏观事件：{evt.title}</b> — <span style={{ color: "#fde68a" }}>{evt.desc}</span>
          </span>
          <span style={{ fontSize: 11, color: "#94a3b8" }}>已完成跨城供应链 {snap.completedBatches} 批</span>
        </div>

        {/* Inline Action Feedback Toast (always visible above modal content) */}
        {feedback && (
          <div
            style={{
              padding: "7px 20px",
              background: feedback.ok ? "rgba(16,185,129,0.2)" : "rgba(239,68,68,0.2)",
              borderBottom: feedback.ok ? "1px solid rgba(52,211,153,0.35)" : "1px solid rgba(248,113,113,0.35)",
              color: feedback.ok ? "#a7f3d0" : "#fecaca",
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            {feedback.text}
          </div>
        )}

        {/* Navigation Tabs */}
        <div style={{ display: "flex", gap: 6, padding: "10px 20px", borderBottom: "1px solid rgba(148,163,184,0.15)", flexWrap: "wrap" }}>
          {(
            [
              ["loops", "🎯 六大核心闭环"],
              ["careers", "💼 11城职业与技能"],
              ["chain", "🏭 跨城产业链"],
              ["business", "🏪 商业门店经营"],
              ["cities", "🤝 11城经济与人脉"],
            ] as const
          ).map(([id, label]) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                style={{
                  padding: "7px 14px",
                  borderRadius: 10,
                  border: active ? "1px solid #38bdf8" : "1px solid rgba(148,163,184,0.2)",
                  background: active ? "rgba(56,189,248,0.22)" : "rgba(30,41,59,0.55)",
                  color: active ? "#f0f9ff" : "#cbd5e1",
                  fontSize: 12.5,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Body Content */}
        <div style={{ flex: 1, overflowY: "auto", padding: "16px 20px" }}>
          {/* TAB 1: 6 Core Playable Loops */}
          {tab === "loops" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 12 }}>
              {GBA_CORE_LOOPS.map((loop) => {
                const count = snap.loopCounts[loop.id as GbaLoopId] ?? 0;
                const recCity = GBA_CITY_ECONOMIES.find((c) => c.id === loop.recommendedCity);
                return (
                  <div
                    key={loop.id}
                    style={{
                      padding: 14,
                      borderRadius: 14,
                      background: "rgba(30,41,59,0.62)",
                      border: "1px solid rgba(148,163,184,0.22)",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                      gap: 10,
                    }}
                  >
                    <div>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span style={{ fontSize: 15, fontWeight: 800 }}>
                          {loop.emoji} {loop.name}
                        </span>
                        <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 999, background: "rgba(16,185,129,0.18)", color: "#6ee7b7", fontWeight: 700 }}>
                          已体验 {count} 次
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: "#cbd5e1", marginTop: 6, lineHeight: 1.5 }}>{loop.steps}</div>
                      <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 4 }}>
                        推荐城市：{recCity?.emoji} {recCity?.name} · 联动：{loop.verifies}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <button
                        type="button"
                        onClick={() => run(engine.runQuickLoopAction(loop.id, currentCity, energy))}
                        style={{
                          flex: 1,
                          padding: "8px 12px",
                          borderRadius: 10,
                          border: "none",
                          background: "linear-gradient(135deg, #0ea5e9, #2563eb)",
                          color: "#fff",
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        ▶ {loop.actionLabel}
                      </button>
                      {loop.showcaseSlotId && (
                        <button
                          type="button"
                          onClick={() => {
                            const fp = loop.showcaseSlotId === "street_set_office" ? "set_office" : "set_restaurant";
                            onEnterShowcase(fp);
                            onClose();
                          }}
                          style={{
                            padding: "8px 10px",
                            borderRadius: 10,
                            border: "1px solid rgba(56,189,248,0.4)",
                            background: "rgba(14,165,233,0.14)",
                            color: "#7dd3fc",
                            fontSize: 11.5,
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          🚪 步入1:1实景
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB 2: 11-City Unified Careers & 6 Skills */}
          {tab === "careers" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {/* 6 Skills Bar */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 8 }}>
                {(Object.keys(GBA_SKILL_LABELS) as GbaSkillId[]).map((sk) => {
                  const meta = GBA_SKILL_LABELS[sk];
                  const val = snap.skills[sk] ?? 0;
                  return (
                    <div key={sk} style={{ padding: "8px 10px", borderRadius: 10, background: "rgba(30,41,59,0.65)", border: "1px solid rgba(148,163,184,0.18)" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, fontWeight: 700 }}>
                        <span>{meta.emoji} {meta.name}</span>
                        <span style={{ color: "#38bdf8" }}>{val}</span>
                      </div>
                      <div style={{ height: 5, borderRadius: 999, background: "rgba(15,23,42,0.85)", marginTop: 6, overflow: "hidden" }}>
                        <div style={{ width: `${Math.min(100, val)}%`, height: "100%", background: "linear-gradient(90deg, #38bdf8, #34d399)" }} />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* 12 Flagship Careers */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(295px, 1fr))", gap: 10 }}>
                {GBA_CAREERS.map((c) => {
                  const isActive = snap.activeCareerId === c.id;
                  const lvl = engine.getCareerLevel(c.id);
                  const city = GBA_CITY_ECONOMIES.find((x) => x.id === c.city);
                  const inHomeCity = currentCity === c.city;
                  return (
                    <div
                      key={c.id}
                      style={{
                        padding: 12,
                        borderRadius: 12,
                        background: isActive ? "rgba(14,165,233,0.16)" : "rgba(30,41,59,0.58)",
                        border: isActive ? "1px solid #38bdf8" : "1px solid rgba(148,163,184,0.2)",
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <div>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                          <span style={{ fontSize: 13.5, fontWeight: 800 }}>
                            {c.emoji} {c.title}
                          </span>
                          <span style={{ fontSize: 11, fontWeight: 700, color: "#fbbf24" }}>Lv.{lvl}</span>
                        </div>
                        <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 3 }}>
                          {city?.emoji} {city?.name} · {c.industry} · 基础薪资 ¥{c.basePay}/班
                          {inHomeCity && <span style={{ color: "#34d399", marginLeft: 6 }}>★ 本城+20%</span>}
                        </div>
                        <div style={{ fontSize: 11.5, color: "#cbd5e1", marginTop: 5, lineHeight: 1.45 }}>{c.desc}</div>
                      </div>
                      <div style={{ display: "flex", gap: 6 }}>
                        {isActive ? (
                          <button
                            type="button"
                            onClick={() => run(engine.workCareerShift(currentCity, energy))}
                            style={{
                              flex: 1,
                              padding: "7px 10px",
                              borderRadius: 8,
                              border: "none",
                              background: "linear-gradient(135deg, #10b981, #059669)",
                              color: "#fff",
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: "pointer",
                            }}
                          >
                            💼 执行今日班次 (耗精力 {c.energyCost})
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => run(engine.selectCareer(c.id))}
                            style={{
                              flex: 1,
                              padding: "7px 10px",
                              borderRadius: 8,
                              border: "1px solid rgba(148,163,184,0.35)",
                              background: "rgba(51,65,85,0.65)",
                              color: "#f8fafc",
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: "pointer",
                            }}
                          >
                            应聘 / 转行就职
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: 11-City Cross-City Supply Chain */}
          {tab === "chain" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {/* Active Batches */}
              {snap.activeBatches.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <div style={{ fontSize: 13, fontWeight: 800, color: "#7dd3fc" }}>📦 正在推进的跨城批次 ({snap.activeBatches.length}/3)</div>
                  {snap.activeBatches.map((batch) => {
                    const bp = GBA_SUPPLY_CHAINS.find((x) => x.id === batch.blueprintId);
                    if (!bp) return null;
                    const nextStage = bp.stages[batch.stageIndex];
                    return (
                      <div
                        key={batch.uid}
                        style={{
                          padding: 12,
                          borderRadius: 12,
                          background: "rgba(14,165,233,0.14)",
                          border: "1px solid rgba(56,189,248,0.45)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 12,
                          flexWrap: "wrap",
                        }}
                      >
                        <div>
                          <div style={{ fontSize: 14, fontWeight: 800 }}>
                            {bp.emoji} {bp.name} · 进度 {batch.stageIndex}/{bp.stages.length}
                          </div>
                          <div style={{ fontSize: 12, color: "#cbd5e1", marginTop: 4 }}>
                            已累计投入 ¥{batch.totalInvested} → 下一环：<b>{nextStage?.cityName} · {nextStage?.role}</b>（需 ¥{nextStage?.costYuan}，终局预计回款 ¥{bp.basePayoutYuan}+）
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => run(engine.advanceSupplyChain(batch.uid, money, energy))}
                          style={{
                            padding: "8px 14px",
                            borderRadius: 10,
                            border: "none",
                            background: "linear-gradient(135deg, #f59e0b, #ea580c)",
                            color: "#fff",
                            fontSize: 12.5,
                            fontWeight: 800,
                            cursor: "pointer",
                          }}
                        >
                          {batch.stageIndex === bp.stages.length - 1 ? `💰 在${nextStage?.cityName}终局结汇` : `▶ 推进至${nextStage?.cityName}`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Blueprint Catalog */}
              <div style={{ fontSize: 13, fontWeight: 800, color: "#e2e8f0" }}>🏭 启动新跨城产业链订单（研发 → 制造 → 批发 → 港澳结汇）</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 12 }}>
                {GBA_SUPPLY_CHAINS.map((bp) => {
                  const totalCost = bp.stages.reduce((s, st) => s + st.costYuan, 0);
                  return (
                    <div
                      key={bp.id}
                      style={{
                        padding: 14,
                        borderRadius: 14,
                        background: "rgba(30,41,59,0.62)",
                        border: "1px solid rgba(148,163,184,0.22)",
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "space-between",
                        gap: 10,
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 14.5, fontWeight: 800 }}>{bp.emoji} {bp.name}</div>
                        <div style={{ fontSize: 11.5, color: "#94a3b8", marginTop: 4 }}>{bp.desc}</div>
                        <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 8 }}>
                          {bp.stages.map((st, idx) => (
                            <span
                              key={idx}
                              style={{
                                fontSize: 11,
                                padding: "3px 7px",
                                borderRadius: 6,
                                background: "rgba(15,23,42,0.75)",
                                color: "#e2e8f0",
                                border: "1px solid rgba(148,163,184,0.2)",
                              }}
                            >
                              {idx + 1}. {st.cityName}(¥{st.costYuan})
                            </span>
                          ))}
                        </div>
                        <div style={{ fontSize: 12, color: "#34d399", fontWeight: 700, marginTop: 8 }}>
                          全链投入 ¥{totalCost} → 基础回款 ¥{bp.basePayoutYuan}（可叠加广交会/香港人脉加成）
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => run(engine.startSupplyChain(bp.id, money, currentDay))}
                        style={{
                          padding: "8px 12px",
                          borderRadius: 10,
                          border: "none",
                          background: "linear-gradient(135deg, #0ea5e9, #2563eb)",
                          color: "#fff",
                          fontSize: 12.5,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        🚀 立项启动（首期 ¥{bp.stages[0]!.costYuan}）
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 4: Ownable Businesses (linked directly to 1:1 street showcases!) */}
          {tab === "business" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(305px, 1fr))", gap: 12 }}>
              {GBA_BUSINESSES.map((b) => {
                const owned = snap.ownedBusinesses[b.id];
                const city = GBA_CITY_ECONOMIES.find((c) => c.id === b.city);
                return (
                  <div
                    key={b.id}
                    style={{
                      padding: 14,
                      borderRadius: 14,
                      background: owned ? "rgba(16,185,129,0.12)" : "rgba(30,41,59,0.62)",
                      border: owned ? "1px solid rgba(52,211,153,0.45)" : "1px solid rgba(148,163,184,0.22)",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                      gap: 10,
                    }}
                  >
                    <div>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span style={{ fontSize: 14.5, fontWeight: 800 }}>{b.emoji} {b.name}</span>
                        <span style={{ fontSize: 11, color: "#94a3b8" }}>{city?.emoji} {city?.name}</span>
                      </div>
                      <div style={{ fontSize: 11.5, color: "#cbd5e1", marginTop: 5, lineHeight: 1.45 }}>{b.desc}</div>
                      {owned ? (
                        <div style={{ fontSize: 12, color: "#a7f3d0", marginTop: 8, display: "flex", gap: 10, flexWrap: "wrap" }}>
                          <span>📦 库存 {owned.stock}%</span>
                          <span>👥 团队 Lv.{owned.staffLevel}/{b.maxStaff}</span>
                          <span>💰 累计净赚 ¥{owned.totalProfit}</span>
                        </div>
                      ) : (
                        <div style={{ fontSize: 12, color: "#fbbf24", fontWeight: 700, marginTop: 8 }}>
                          盘店价 ¥{b.buyPrice} · 日基础营收 ¥{b.baseDailyRevenue}/天
                        </div>
                      )}
                    </div>

                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {!owned ? (
                        <button
                          type="button"
                          onClick={() => run(engine.buyBusiness(b.id, money))}
                          style={{
                            flex: 1,
                            padding: "8px 12px",
                            borderRadius: 9,
                            border: "none",
                            background: "linear-gradient(135deg, #f59e0b, #d97706)",
                            color: "#fff",
                            fontSize: 12,
                            fontWeight: 800,
                            cursor: "pointer",
                          }}
                        >
                          🏪 盘下开业 (¥{b.buyPrice})
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => run(engine.restockBusiness(b.id, money))}
                            style={{
                              flex: 1,
                              padding: "7px 8px",
                              borderRadius: 8,
                              border: "1px solid rgba(56,189,248,0.4)",
                              background: "rgba(14,165,233,0.18)",
                              color: "#e0f2fe",
                              fontSize: 11.5,
                              fontWeight: 700,
                              cursor: "pointer",
                            }}
                          >
                            📦 补货 (¥{b.stockCost})
                          </button>
                          <button
                            type="button"
                            disabled={owned.staffLevel >= b.maxStaff}
                            onClick={() => run(engine.upgradeBusinessStaff(b.id, money))}
                            style={{
                              flex: 1,
                              padding: "7px 8px",
                              borderRadius: 8,
                              border: "1px solid rgba(16,185,129,0.4)",
                              background: owned.staffLevel >= b.maxStaff ? "rgba(51,65,85,0.4)" : "rgba(16,185,129,0.2)",
                              color: "#d1fae5",
                              fontSize: 11.5,
                              fontWeight: 700,
                              cursor: owned.staffLevel >= b.maxStaff ? "default" : "pointer",
                            }}
                          >
                            {owned.staffLevel >= b.maxStaff ? "👥 团队满级" : `👥 扩招 (¥${b.staffHireCost * owned.staffLevel})`}
                          </button>
                        </>
                      )}
                      {b.showcaseFloorplanId && (
                        <button
                          type="button"
                          onClick={() => {
                            onEnterShowcase(b.showcaseFloorplanId!);
                            onClose();
                          }}
                          style={{
                            padding: "7px 10px",
                            borderRadius: 8,
                            border: "1px solid rgba(250,204,21,0.45)",
                            background: "rgba(250,204,21,0.14)",
                            color: "#fef08a",
                            fontSize: 11.5,
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          🚪 步入1:1实景
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB 5: 11-City Economy Board + Cross-City NPC Contacts */}
          {tab === "cities" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 800, marginBottom: 8 }}>🤝 大湾区核心人脉网（好感 ≥ 40 解锁永久产业加成）</div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 10 }}>
                  {GBA_CONTACTS.map((npc) => {
                    const aff = snap.contactAffinity[npc.id] ?? 0;
                    const unlocked = aff >= 40;
                    const city = GBA_CITY_ECONOMIES.find((c) => c.id === npc.city);
                    return (
                      <div
                        key={npc.id}
                        style={{
                          padding: 12,
                          borderRadius: 12,
                          background: unlocked ? "rgba(16,185,129,0.12)" : "rgba(30,41,59,0.6)",
                          border: unlocked ? "1px solid rgba(52,211,153,0.45)" : "1px solid rgba(148,163,184,0.2)",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <span style={{ fontSize: 13.5, fontWeight: 800 }}>
                            {npc.emoji} {npc.name} · <span style={{ fontWeight: 600, color: "#94a3b8" }}>{npc.role}</span>
                          </span>
                          <span style={{ fontSize: 11, color: unlocked ? "#34d399" : "#fbbf24", fontWeight: 700 }}>
                            好感 {aff}/100 {unlocked ? "✓" : ""}
                          </span>
                        </div>
                        <div style={{ fontSize: 11.5, color: "#cbd5e1", marginTop: 4 }}>
                          常驻：{city?.emoji} {city?.name} · {npc.perkDesc}
                        </div>
                        <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
                          <button
                            type="button"
                            onClick={() => run(engine.meetContact(npc.id, money, false))}
                            style={{
                              flex: 1,
                              padding: "6px 8px",
                              borderRadius: 8,
                              border: "1px solid rgba(148,163,184,0.3)",
                              background: "rgba(51,65,85,0.7)",
                              color: "#f8fafc",
                              fontSize: 11.5,
                              fontWeight: 700,
                              cursor: "pointer",
                            }}
                          >
                            💬 联络 (+10)
                          </button>
                          <button
                            type="button"
                            onClick={() => run(engine.meetContact(npc.id, money, true))}
                            style={{
                              flex: 1,
                              padding: "6px 8px",
                              borderRadius: 8,
                              border: "none",
                              background: "linear-gradient(135deg, #ec4899, #8b5cf6)",
                              color: "#fff",
                              fontSize: 11.5,
                              fontWeight: 700,
                              cursor: "pointer",
                            }}
                          >
                            🎁 赠礼结交 (¥160, +20)
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <div style={{ fontSize: 13.5, fontWeight: 800, marginBottom: 8 }}>🗺️ 粤港澳大湾区 11 城经济与产业链总览</div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(235px, 1fr))", gap: 8 }}>
                  {GBA_CITY_ECONOMIES.map((c) => {
                    const isHere = c.id === currentCity;
                    return (
                      <div
                        key={c.id}
                        style={{
                          padding: 10,
                          borderRadius: 10,
                          background: isHere ? "rgba(56,189,248,0.16)" : "rgba(30,41,59,0.55)",
                          border: isHere ? "1px solid #38bdf8" : "1px solid rgba(148,163,184,0.18)",
                          display: "flex",
                          flexDirection: "column",
                          justifyContent: "space-between",
                          gap: 6,
                        }}
                      >
                        <div>
                          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, fontWeight: 800 }}>
                            <span>{c.emoji} {c.name}</span>
                            <span style={{ fontSize: 10.5, color: "#94a3b8" }}>{c.currencyLabel} · {c.costOfLiving}×</span>
                          </div>
                          <div style={{ fontSize: 11, color: "#7dd3fc", marginTop: 2 }}>产业链：{c.chainRole}</div>
                          <div style={{ fontSize: 11, color: "#cbd5e1", marginTop: 2 }}>{c.signaturePlay}</div>
                          <div style={{ fontSize: 10.5, color: "#fde68a", marginTop: 3 }}>🏛️ 1:1实景：{c.signatureShowcaseLabel}</div>
                        </div>
                        <div style={{ display: "flex", gap: 6 }}>
                          <button
                            type="button"
                            disabled={isHere}
                            onClick={() => {
                              onTravelCity(c.id);
                              onClose();
                            }}
                            style={{
                              flex: 1,
                              padding: "5px 6px",
                              borderRadius: 7,
                              border: "none",
                              background: isHere ? "rgba(51,65,85,0.45)" : "rgba(56,189,248,0.22)",
                              color: isHere ? "#94a3b8" : "#e0f2fe",
                              fontSize: 11,
                              fontWeight: 700,
                              cursor: isHere ? "default" : "pointer",
                            }}
                          >
                            {isHere ? "📍 当前城市" : `🚄 前往${c.name}`}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onEnterShowcase(c.signatureShowcaseId);
                              onClose();
                            }}
                            style={{
                              padding: "5px 8px",
                              borderRadius: 7,
                              border: "1px solid rgba(250,204,21,0.45)",
                              background: "rgba(250,204,21,0.14)",
                              color: "#fef08a",
                              fontSize: 11,
                              fontWeight: 700,
                              cursor: "pointer",
                              whiteSpace: "nowrap",
                            }}
                          >
                            🚪 1:1实景
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
