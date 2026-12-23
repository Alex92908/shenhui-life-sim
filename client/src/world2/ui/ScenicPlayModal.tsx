import React, { useState } from "react";
import type { WorldRegionId } from "../cityData";
import { GBA_11_CITIES } from "../data/gba11CityProjects";
import {
  ALL_GBA_SCENIC_SPOTS,
  ANNUAL_PASS_PRICE,
  type ScenicTicketSpec,
} from "../data/gba11ScenicCatalog";
import { SCENIC_UNIQUE_EXPERIENCES } from "../data/scenicUniquePlay";
import type { FreeLifeActionId, ScenicSnapshot } from "../render/scenicAttractions";

export type ScenicPaymentMethod = "wechat" | "alipay" | "meituan" | "annual_pass";

export interface ScenicPaymentReceipt {
  method: ScenicPaymentMethod;
  methodLabel: string;
  paidAmount: number;
  verifyCode: string;
}

export interface ScenicPlayModalProps {
  regionId: WorldRegionId;
  regionName: string;
  money: number;
  hasAnnualPass: boolean;
  completedStamps?: readonly string[];
  snap: ScenicSnapshot;
  /** When opened directly from a specific landmark card (e.g. OH Bay Ferris Wheel), jump straight to that attraction's ticket checkout! */
  initialSpot?: ScenicTicketSpec | null;
  onClose: () => void;
  onBuyAnnualPass: () => void;
  onEnterAttraction: (spec: ScenicTicketSpec, useVip: boolean, receipt?: ScenicPaymentReceipt) => void;
  onLifeAction: (action: FreeLifeActionId) => void;
}

const LIFE_ACTIONS: ReadonlyArray<{ id: FreeLifeActionId; icon: string; label: string; desc: string }> = [
  { id: "eat_dimsum", icon: "🍜", label: "吃饭/广式早茶", desc: "3D 手持美食 · 饱腹 +45" },
  { id: "drink_beer", icon: "🍻", label: "喝酒/精酿微醺", desc: "3D 酒瓶 + 微醺镜头 · 心情 +35" },
  { id: "drink_coffee", icon: "☕", label: "喝咖啡/冻柠茶", desc: "3D 咖啡杯 · 精力 +38" },
  { id: "dance_street", icon: "💃", label: "街头热舞蹦迪", desc: "即兴热舞动作 · 心情 +36" },
  { id: "meditate", icon: "🧘", label: "公园打坐吐纳", desc: "灵气光环 · 精力 +40" },
  { id: "selfie_pose", icon: "🤳", label: "游客自拍打卡", desc: "比耶打卡 · 心情 +22" },
];

export const ScenicPlayModal: React.FC<ScenicPlayModalProps> = ({
  regionId,
  regionName,
  money,
  hasAnnualPass,
  completedStamps = [],
  snap,
  initialSpot,
  onClose,
  onBuyAnnualPass,
  onEnterAttraction,
  onLifeAction,
}) => {
  const [useVip, setUseVip] = useState(false);
  const [cityFilter, setCityFilter] = useState<WorldRegionId | "all">(initialSpot && initialSpot.cityId !== "all" ? initialSpot.cityId : regionId);
  const [checkoutSpec, setCheckoutSpec] = useState<ScenicTicketSpec | null>(initialSpot ?? null);
  const [payMethod, setPayMethod] = useState<ScenicPaymentMethod>(hasAnnualPass ? "annual_pass" : "meituan");
  const [payState, setPayState] = useState<"idle" | "scanning" | "paid">("idle");
  const [verifyCode, setVerifyCode] = useState<string>("8842 9106 3357");

  const baseSpots =
    cityFilter === "all"
      ? ALL_GBA_SCENIC_SPOTS
      : ALL_GBA_SCENIC_SPOTS.filter((s) => s.cityId === cityFilter || s.cityId === "all");
  const filteredSpots = initialSpot
    ? [initialSpot, ...baseSpots.filter((s) => s.id !== initialSpot.id)]
    : baseSpots;

  const openCheckoutOrEnter = (spec: ScenicTicketSpec) => {
    const isFree = spec.ticketPrice === 0;
    if (isFree && !useVip) {
      onEnterAttraction(spec, false, {
        method: "wechat",
        methodLabel: "免票入园",
        paidAmount: 0,
        verifyCode: "FREE-0000",
      });
      return;
    }
    const code = `${Math.floor(1000 + Math.random() * 9000)} ${Math.floor(1000 + Math.random() * 9000)} ${Math.floor(1000 + Math.random() * 9000)}`;
    setVerifyCode(code);
    setPayMethod(hasAnnualPass ? "annual_pass" : "meituan");
    setPayState("idle");
    setCheckoutSpec(spec);
  };

  const renderAttractionCard = (spec: ScenicTicketSpec) => {
    const isFree = spec.ticketPrice === 0 || hasAnnualPass;
    const totalCost = isFree ? 0 : spec.ticketPrice + (useVip ? spec.vipExtra : 0);
    const affordable = money >= totalCost;
    const skipQueue = hasAnnualPass || useVip || spec.queueSec === 0;
    return (
      <button
        key={spec.id}
        type="button"
        disabled={!affordable}
        onClick={() => openCheckoutOrEnter(spec)}
        style={{
          textAlign: "left",
          padding: "10px 12px",
          borderRadius: 13,
          border: `1px solid ${spec.accent}66`,
          background: `linear-gradient(135deg, ${spec.accent}24, rgba(30,41,59,0.78))`,
          color: "#f8fafc",
          cursor: affordable ? "pointer" : "not-allowed",
          opacity: affordable ? 1 : 0.52,
          display: "flex",
          flexDirection: "column",
          gap: 3,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
          <span style={{ fontSize: 20 }}>{spec.emoji}</span>
          <span
            style={{
              fontSize: 11,
              fontWeight: 800,
              padding: "2px 7px",
              borderRadius: 99,
              background: isFree ? "rgba(34,197,94,0.24)" : "rgba(250,204,21,0.2)",
              color: isFree ? "#86efac" : "#fde047",
            }}
          >
            {hasAnnualPass && spec.ticketPrice > 0
              ? "💳 年卡免票"
              : totalCost === 0
                ? "免费入场"
                : `🎟️ ¥${totalCost}`}
          </span>
        </div>
        <div style={{ fontWeight: 800, fontSize: 13 }}>{spec.name}</div>
        {SCENIC_UNIQUE_EXPERIENCES[spec.id] && (
          <div style={{ fontSize: 11, color: "#fde68a", fontWeight: 700, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <span>🎯 {SCENIC_UNIQUE_EXPERIENCES[spec.id]!.gameplayTitle}</span>
            {completedStamps.includes(spec.id) && (
              <span style={{ fontSize: 10, padding: "1px 6px", borderRadius: 99, background: "rgba(34,197,94,0.28)", color: "#86efac" }}>
                ✅ {SCENIC_UNIQUE_EXPERIENCES[spec.id]!.stampTitle}
              </span>
            )}
          </div>
        )}
        <div style={{ fontSize: 11, opacity: 0.82 }}>{spec.desc}</div>
        <div style={{ fontSize: 10.5, color: skipQueue ? "#7dd3fc" : "#fca5a5", marginTop: 2 }}>
          {spec.queueSec === 0
            ? "✨ 开放式景区 · 无需排队"
            : skipQueue
              ? "⚡ VIP 优速通道 · 免排队直接检票"
              : `👥 现场排队约 ${spec.queuePeople} 人（需等 ${spec.queueSec}s）`}
        </div>
      </button>
    );
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 96,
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
          width: "min(760px, 96vw)",
          maxHeight: "88vh",
          overflowY: "auto",
          borderRadius: 18,
          background: "linear-gradient(180deg, rgba(14,22,38,0.97), rgba(10,15,26,0.98))",
          border: "1px solid rgba(56,189,248,0.42)",
          boxShadow: "0 24px 64px rgba(0,0,0,0.58)",
          color: "#f1f5f9",
          padding: "18px 20px",
          fontFamily: "system-ui, -apple-system, 'PingFang SC', sans-serif",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, marginBottom: 12 }}>
          <div>
            <div style={{ fontSize: 18, fontWeight: 800 }}>🎡 {regionName} · 11城景区售票大厅 & {ALL_GBA_SCENIC_SPOTS.length}处独立玩法</div>
            <div style={{ fontSize: 12, color: "rgba(203,213,225,0.78)", marginTop: 3 }}>
              每个景区均配专属 3 步独立互动挑战与纪念印章 · 已收集 <strong style={{ color: "#fde047" }}>{completedStamps.length} / {ALL_GBA_SCENIC_SPOTS.length}</strong> 枚大湾区景区印章（{Math.round((completedStamps.length / Math.max(1, ALL_GBA_SCENIC_SPOTS.length)) * 100)}%）
            </div>
            <div style={{ marginTop: 6, height: 6, borderRadius: 99, background: "rgba(15,23,42,0.85)", overflow: "hidden", maxWidth: 420 }}>
              <div
                style={{
                  width: `${Math.min(100, Math.round((completedStamps.length / Math.max(1, ALL_GBA_SCENIC_SPOTS.length)) * 100))}%`,
                  height: "100%",
                  background: "linear-gradient(90deg, #f59e0b, #fde047, #34d399)",
                  transition: "width 0.3s ease",
                }}
              />
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ background: "rgba(255,255,255,0.1)", color: "#fff", border: "none", borderRadius: 10, padding: "6px 12px", cursor: "pointer", fontWeight: 700, whiteSpace: "nowrap" }}
          >
            ✕ 关闭
          </button>
        </div>

        {/* Ticketing Control Bar: VIP Fast-Pass Toggle + 11-City Annual Pass */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            padding: "9px 12px",
            borderRadius: 12,
            background: "rgba(30,41,59,0.78)",
            border: "1px solid rgba(148,163,184,0.26)",
            marginBottom: 14,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span style={{ fontSize: 12.5, fontWeight: 700 }}>
              💰 当前余额：<b style={{ color: "#facc15" }}>¥{money.toLocaleString()}</b>
            </span>
            {!hasAnnualPass && (
              <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, cursor: "pointer", color: "#7dd3fc", fontWeight: 700 }}>
                <input type="checkbox" checked={useVip} onChange={(e) => setUseVip(e.target.checked)} />
                ⚡ 加购 VIP 优速通（+¥15~¥120 · 免排队直接检票）
              </label>
            )}
          </div>
          {hasAnnualPass ? (
            <span style={{ fontSize: 12, fontWeight: 800, color: "#4ade80", padding: "4px 10px", borderRadius: 99, background: "rgba(34,197,94,0.18)" }}>
              ✅ 已持有大湾区 11 城文旅年卡（全景区免票 + VIP 免排队）
            </span>
          ) : (
            <button
              type="button"
              disabled={money < ANNUAL_PASS_PRICE}
              onClick={onBuyAnnualPass}
              style={{
                padding: "5px 11px",
                borderRadius: 9,
                border: "1px solid rgba(250,204,21,0.55)",
                background: "rgba(234,179,8,0.22)",
                color: "#fef08a",
                fontSize: 12,
                fontWeight: 800,
                cursor: money >= ANNUAL_PASS_PRICE ? "pointer" : "not-allowed",
                opacity: money >= ANNUAL_PASS_PRICE ? 1 : 0.5,
              }}
            >
              💳 办理 11 城文旅年卡（¥{ANNUAL_PASS_PRICE} · 全免票免排队）
            </button>
          )}
        </div>

        {/* 11-City Scenic Filter Tabs */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
          <button
            type="button"
            onClick={() => setCityFilter("all")}
            style={{
              padding: "4px 10px",
              borderRadius: 999,
              border: cityFilter === "all" ? "1.5px solid #38bdf8" : "1px solid rgba(148,163,184,0.28)",
              background: cityFilter === "all" ? "rgba(14,165,233,0.28)" : "rgba(30,41,59,0.65)",
              color: cityFilter === "all" ? "#e0f2fe" : "#cbd5e1",
              fontSize: 11.5,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            全部 11 城 ({ALL_GBA_SCENIC_SPOTS.length})
          </button>
          {GBA_11_CITIES.map((c) => {
            const active = cityFilter === c.id;
            const cnt = ALL_GBA_SCENIC_SPOTS.filter((s) => s.cityId === c.id).length;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setCityFilter(c.id)}
                style={{
                  padding: "4px 9px",
                  borderRadius: 999,
                  border: active ? "1.5px solid #38bdf8" : "1px solid rgba(148,163,184,0.28)",
                  background: active ? "rgba(14,165,233,0.28)" : "rgba(30,41,59,0.65)",
                  color: active ? "#e0f2fe" : "#cbd5e1",
                  fontSize: 11.5,
                  fontWeight: active ? 800 : 600,
                  cursor: "pointer",
                }}
              >
                {c.name} ({cnt})
              </button>
            );
          })}
        </div>

        {/* Filtered Scenic Grid */}
        <div style={{ fontSize: 13, fontWeight: 800, color: "#7dd3fc", marginBottom: 8 }}>
          🎢 {cityFilter === "all" ? "大湾区 11 城全部实景景区" : `${GBA_11_CITIES.find((c) => c.id === cityFilter)?.name ?? regionName}实景景区（含爬山看日出 / 游乐园 / 室内剧场 / 滨水）`}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))", gap: 8, marginBottom: 16 }}>
          {filteredSpots.map(renderAttractionCard)}
        </div>

        {/* Section 3: Infinite Free-Life Actions */}
        <div style={{ fontSize: 13, fontWeight: 800, color: "#fde047", marginBottom: 8 }}>
          🍜 无限自由度生活动作（随时随地 · 3D 手持道具）
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(185px, 1fr))", gap: 8 }}>
          {LIFE_ACTIONS.map((act) => {
            const active = snap.activeLifeAction === act.id;
            return (
              <button
                key={act.id}
                type="button"
                onClick={() => onLifeAction(act.id)}
                style={{
                  textAlign: "left",
                  padding: "9px 11px",
                  borderRadius: 12,
                  border: active ? "1.5px solid #facc15" : "1px solid rgba(148,163,184,0.25)",
                  background: active ? "rgba(234,179,8,0.22)" : "rgba(30,41,59,0.68)",
                  color: "#f8fafc",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 9,
                }}
              >
                <span style={{ fontSize: 22 }}>{act.icon}</span>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>{act.label}</div>
                  <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 2 }}>{act.desc}</div>
                </div>
              </button>
            );
          })}
        </div>
        {/* QR Scan-to-Pay Checkout Overlay (WeChat / Alipay / Meituan / Annual Pass) */}
        {checkoutSpec && (() => {
          const baseCost = checkoutSpec.ticketPrice + (useVip ? checkoutSpec.vipExtra : 0);
          const meituanDiscount = payMethod === "meituan" && baseCost >= 50 && !hasAnnualPass ? 10 : 0;
          const finalCost = hasAnnualPass || payMethod === "annual_pass" ? 0 : Math.max(0, baseCost - meituanDiscount);
          const canPay = money >= finalCost;
          const themeMap: Record<ScenicPaymentMethod, { label: string; badge: string; color: string; bg: string; desc: string }> = {
            meituan: {
              label: "美团支付 / 团购",
              badge: meituanDiscount > 0 ? "美团立减 ¥10" : "美团核销",
              color: "#facc15",
              bg: "rgba(250,204,21,0.16)",
              desc: "扫码核销美团团购券，自动打印实体票 + 12位核销码",
            },
            wechat: {
              label: "微信支付",
              badge: "免密扫码",
              color: "#22c55e",
              bg: "rgba(34,197,94,0.16)",
              desc: "微信扫一扫售票厅收款码，实时出票入园",
            },
            alipay: {
              label: "支付宝",
              badge: "蚂蚁信用",
              color: "#38bdf8",
              bg: "rgba(56,189,248,0.16)",
              desc: "支付宝扫一扫售票厅收款码，电子票同步核销",
            },
            annual_pass: {
              label: "大湾区年卡",
              badge: "年卡 0 元",
              color: "#c084fc",
              bg: "rgba(192,132,252,0.18)",
              desc: "年卡刷码 0 元出票 + VIP 优速通道免排队",
            },
          };
          const activeTheme = themeMap[payMethod];
          const handleConfirmPay = () => {
            if (!canPay || payState !== "idle") return;
            setPayState("scanning");
            window.setTimeout(() => {
              setPayState("paid");
              window.setTimeout(() => {
                const chosen = checkoutSpec;
                setCheckoutSpec(null);
                setPayState("idle");
                onEnterAttraction(chosen, useVip, {
                  method: payMethod,
                  methodLabel: activeTheme.label,
                  paidAmount: finalCost,
                  verifyCode,
                });
              }, 520);
            }, 420);
          };
          return (
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                position: "fixed",
                inset: 0,
                zIndex: 110,
                background: "rgba(5,9,18,0.78)",
                backdropFilter: "blur(8px)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: 16,
              }}
            >
              <div
                style={{
                  width: "min(440px, 94vw)",
                  borderRadius: 18,
                  background: "linear-gradient(180deg, #0f172a, #090e1a)",
                  border: `1.5px solid ${activeTheme.color}88`,
                  boxShadow: "0 24px 64px rgba(0,0,0,0.7)",
                  padding: "18px 20px",
                  color: "#f8fafc",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                  <div style={{ fontSize: 16, fontWeight: 800 }}>📱 售票厅扫码收银台</div>
                  <button
                    type="button"
                    onClick={() => { setCheckoutSpec(null); setPayState("idle"); }}
                    style={{ background: "rgba(255,255,255,0.1)", color: "#fff", border: "none", borderRadius: 8, padding: "4px 10px", cursor: "pointer", fontSize: 12, fontWeight: 700 }}
                  >
                    返回
                  </button>
                </div>

                {/* Attraction & Price Summary */}
                <div style={{ padding: "10px 12px", borderRadius: 12, background: "rgba(30,41,59,0.75)", marginBottom: 12 }}>
                  <div style={{ fontSize: 14, fontWeight: 800 }}>{checkoutSpec.emoji} {checkoutSpec.name}</div>
                  <div style={{ fontSize: 11.5, color: "#94a3b8", marginTop: 3 }}>
                    {useVip ? "⚡ VIP 优速通道票" : "🎟️ 标准成人单次票"} · 商户：{checkoutSpec.name} 售票厅
                  </div>
                  <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: 6 }}>
                    <span style={{ fontSize: 24, fontWeight: 900, color: activeTheme.color }}>¥{finalCost.toFixed(2)}</span>
                    {meituanDiscount > 0 && (
                      <span style={{ fontSize: 11.5, color: "#fde047", textDecoration: "none", background: "rgba(250,204,21,0.18)", padding: "1px 6px", borderRadius: 6 }}>
                        原价 ¥{baseCost} · 美团团购立减 ¥{meituanDiscount}
                      </span>
                    )}
                  </div>
                </div>

                {/* Payment Method Switcher: Meituan / WeChat / Alipay / Annual Pass */}
                <div style={{ display: "grid", gridTemplateColumns: hasAnnualPass ? "repeat(4, 1fr)" : "repeat(3, 1fr)", gap: 6, marginBottom: 12 }}>
                  {(["meituan", "wechat", "alipay", ...(hasAnnualPass ? ["annual_pass" as const] : [])] as ScenicPaymentMethod[]).map((m) => {
                    const t = themeMap[m];
                    const active = payMethod === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setPayMethod(m)}
                        style={{
                          padding: "7px 4px",
                          borderRadius: 10,
                          border: active ? `1.5px solid ${t.color}` : "1px solid rgba(148,163,184,0.25)",
                          background: active ? t.bg : "rgba(30,41,59,0.5)",
                          color: active ? "#fff" : "#cbd5e1",
                          cursor: "pointer",
                          fontSize: 11.5,
                          fontWeight: active ? 800 : 600,
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          gap: 2,
                        }}
                      >
                        <span>{m === "meituan" ? "🟡 美团" : m === "wechat" ? "🟢 微信" : m === "alipay" ? "🔵 支付宝" : "👑 年卡"}</span>
                        <span style={{ fontSize: 9.5, color: t.color }}>{t.badge}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Crisp QR Code Box with Laser Scan Bar */}
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    padding: "14px 12px",
                    borderRadius: 14,
                    background: "#ffffff",
                    color: "#0f172a",
                    marginBottom: 12,
                    position: "relative",
                    overflow: "hidden",
                  }}
                >
                  <div style={{ fontSize: 11.5, fontWeight: 800, color: "#0f172a", marginBottom: 6 }}>
                    {payMethod === "meituan" ? "美团团购核销码 / 支付码" : payMethod === "wechat" ? "微信支付收款码" : payMethod === "alipay" ? "支付宝收款码" : "大湾区文旅年卡核销码"}
                  </div>
                  <svg width="132" height="132" viewBox="0 0 21 21" style={{ display: "block", borderRadius: 6 }}>
                    <rect width="21" height="21" fill="#ffffff" />
                    {/* 3 QR finder squares */}
                    <rect x="1" y="1" width="6" height="6" fill="#0f172a" />
                    <rect x="2" y="2" width="4" height="4" fill="#ffffff" />
                    <rect x="3" y="3" width="2" height="2" fill="#0f172a" />
                    <rect x="14" y="1" width="6" height="6" fill="#0f172a" />
                    <rect x="15" y="2" width="4" height="4" fill="#ffffff" />
                    <rect x="16" y="3" width="2" height="2" fill="#0f172a" />
                    <rect x="1" y="14" width="6" height="6" fill="#0f172a" />
                    <rect x="2" y="15" width="4" height="4" fill="#ffffff" />
                    <rect x="3" y="16" width="2" height="2" fill="#0f172a" />
                    {/* Deterministic QR data modules */}
                    {[
                      [8, 1], [10, 1], [12, 1], [9, 2], [11, 2], [8, 3], [12, 3], [9, 4], [10, 4], [8, 5], [11, 5], [12, 5],
                      [1, 8], [3, 8], [5, 8], [8, 8], [10, 8], [13, 8], [15, 8], [18, 8], [19, 8],
                      [2, 9], [4, 9], [7, 9], [9, 9], [12, 9], [14, 9], [17, 9], [19, 9],
                      [1, 10], [5, 10], [8, 10], [11, 10], [13, 10], [16, 10], [18, 10],
                      [3, 11], [6, 11], [9, 11], [10, 11], [14, 11], [15, 11], [19, 11],
                      [2, 12], [4, 12], [8, 12], [12, 12], [13, 12], [17, 12], [18, 12],
                      [8, 14], [10, 14], [13, 14], [16, 14], [19, 14],
                      [9, 15], [11, 15], [14, 15], [15, 15], [18, 15],
                      [8, 16], [12, 16], [13, 16], [17, 16], [19, 16],
                      [9, 17], [10, 17], [14, 17], [16, 17], [18, 17],
                      [8, 18], [11, 18], [13, 18], [15, 18], [19, 18],
                      [9, 19], [12, 19], [14, 19], [17, 19], [18, 19],
                    ].map(([qx, qy], idx) => (
                      <rect key={idx} x={qx} y={qy} width="1" height="1" fill="#0f172a" />
                    ))}
                  </svg>
                  <div style={{ fontSize: 11, fontFamily: "monospace", fontWeight: 800, color: "#334155", marginTop: 6, letterSpacing: 1 }}>
                    核销码：{verifyCode}
                  </div>
                  {payState === "scanning" && (
                    <div
                      style={{
                        position: "absolute",
                        inset: 0,
                        background: "rgba(15,23,42,0.55)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        color: activeTheme.color,
                        fontWeight: 900,
                        fontSize: 15,
                      }}
                    >
                      📡 正在扫码核销中...
                    </div>
                  )}
                  {payState === "paid" && (
                    <div
                      style={{
                        position: "absolute",
                        inset: 0,
                        background: "rgba(6,78,59,0.88)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        color: "#86efac",
                        fontWeight: 900,
                        fontSize: 15,
                      }}
                    >
                      ✅ 支付成功！正在打印实体门票...
                    </div>
                  )}
                </div>

                <div style={{ fontSize: 11, color: "#94a3b8", textAlign: "center", marginBottom: 10 }}>
                  {activeTheme.desc}（当前余额：¥{money}）
                </div>

                <button
                  type="button"
                  disabled={!canPay || payState !== "idle"}
                  onClick={handleConfirmPay}
                  style={{
                    width: "100%",
                    padding: "11px 14px",
                    borderRadius: 12,
                    border: "none",
                    background: !canPay
                      ? "#475569"
                      : payMethod === "meituan"
                        ? "linear-gradient(135deg, #facc15, #f59e0b)"
                        : payMethod === "wechat"
                          ? "linear-gradient(135deg, #22c55e, #16a34a)"
                          : payMethod === "alipay"
                            ? "linear-gradient(135deg, #38bdf8, #0284c7)"
                            : "linear-gradient(135deg, #c084fc, #7c3aed)",
                    color: payMethod === "meituan" ? "#0f172a" : "#ffffff",
                    fontWeight: 900,
                    fontSize: 14,
                    cursor: canPay && payState === "idle" ? "pointer" : "not-allowed",
                  }}
                >
                  {!canPay
                    ? `余额不足（需 ¥${finalCost}）`
                    : payState === "scanning"
                      ? "📡 扫码验证中..."
                      : payState === "paid"
                        ? "🎫 出票成功 · 前往售票厅取票"
                        : `📱 手机扫一扫 · ${activeTheme.label} ¥${finalCost}`}
                </button>
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
};
