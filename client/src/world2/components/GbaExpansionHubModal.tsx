import React, { useEffect, useRef, useState } from "react";
import {
  GBA_GARAGE_CARS,
  GBA_RACE_CIRCUITS,
  GARAGE_PAINTS,
  getActiveVehicleTuning,
  loadGarageState,
  saveGarageState,
  type GarageState,
  type RaceCircuitId,
} from "../gameplay/streetRacingAndGarage";
import {
  GBA_COOKING_DISHES,
  LINGNAN_MARTIAL_CHALLENGES,
  type CookingDishSpec,
} from "../gameplay/lingnanCulturePlay";
import {
  captureAndPublishVlog,
  GBA_STREET_ENCOUNTERS,
  loadVlogAndFitnessState,
  saveVlogAndFitnessState,
  type StreetEncounterKind,
  type VlogAndFitnessState,
} from "../gameplay/streetEncountersAndVlog";
import {
  BILLIARD_BALL_R,
  BILLIARD_POCKETS,
  BILLIARD_TABLE_H,
  BILLIARD_TABLE_W,
  createInitialBilliardBalls,
  evaluateGolfShot,
  stepBilliardsPhysics,
  type BilliardBall,
} from "../gameplay/companionAndArenaSports";
import { GBA_COMPANIONS } from "../gameplay/lifeProgression";

export type ExpansionTab = "racing" | "lingnan" | "encounters" | "companion_arena";

export interface GbaExpansionHubModalProps {
  open: boolean;
  initialTab?: ExpansionTab;
  money: number;
  cityLabel: string;
  weatherLabel: string;
  hourLabel: string;
  activeCompanionId: string | null;
  getWebGLCanvas: () => HTMLCanvasElement | null;
  onAdjustStats: (delta: { money?: number; mood?: number; energy?: number; hp?: number; toast?: string }) => void;
  onStartRace: (circuitId: RaceCircuitId) => void;
  onApplyGarageTuning: (tuning: ReturnType<typeof getActiveVehicleTuning>) => void;
  onStartDragonBoat: () => void;
  onSpawnEncounter: (kind: StreetEncounterKind) => void;
  onSummonCompanion: (companionId: string) => void;
  onDismissCompanion: () => void;
  onClose: () => void;
}

export const GbaExpansionHubModal: React.FC<GbaExpansionHubModalProps> = ({
  open,
  initialTab = "racing",
  money,
  cityLabel,
  weatherLabel,
  hourLabel,
  activeCompanionId,
  getWebGLCanvas,
  onAdjustStats,
  onStartRace,
  onApplyGarageTuning,
  onStartDragonBoat,
  onSpawnEncounter,
  onSummonCompanion,
  onDismissCompanion,
  onClose,
}) => {
  const [tab, setTab] = useState<ExpansionTab>(initialTab);
  const [garage, setGarage] = useState<GarageState>(() => loadGarageState());
  const [vlog, setVlog] = useState<VlogAndFitnessState>(() => loadVlogAndFitnessState());

  // 🍜 Cooking interactive state
  const [cookingDish, setCookingDish] = useState<CookingDishSpec>(GBA_COOKING_DISHES[0]!);
  const [wokHeat, setWokHeat] = useState(50);
  const [cookStep, setCookStep] = useState(0);
  const [cookQuality, setCookQuality] = useState(0);

  // 🦁 Martial Arts interactive state
  const [martialIdx, setMartialIdx] = useState(0);
  const [martialStep, setMartialStep] = useState(0);
  const [martialHits, setMartialHits] = useState(0);

  // 🎱 / ⛳ / 🥊 / 🧗 Arena sub-tab
  const [arenaMode, setArenaMode] = useState<"billiards" | "golf" | "boxing" | "climbing">("billiards");

  // 🎱 Billiards live physics canvas
  const billiardCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const ballsRef = useRef<BilliardBall[]>(createInitialBilliardBalls());
  const [aimDeg, setAimDeg] = useState(0);
  const [shotPower, setShotPower] = useState(72);
  const [pottedCount, setPottedCount] = useState(0);

  // ⛳ Golf 3-click swing state
  const [golfDist, setGolfDist] = useState(215);
  const [golfStrokes, setGolfStrokes] = useState(0);
  const [golfWind, setGolfWind] = useState(6);
  const [golfCursor, setGolfCursor] = useState(50);
  const [golfMsg, setGolfMsg] = useState("点击「挥杆击球」在绿色中心区击出完美小鸟球！");

  // 🥊 Boxing bout state
  const [boxPlayerHp, setBoxPlayerHp] = useState(100);
  const [boxAiHp, setBoxAiHp] = useState(100);
  const [boxStamina, setBoxStamina] = useState(100);
  const [boxLog, setBoxLog] = useState("🔔 湾区拳王争霸赛开始！选择直拳、重勾拳或闪避反击！");

  // 🧗 Rock Climbing state
  const [climbHeight, setClimbHeight] = useState(0);
  const [climbGrip, setClimbGrip] = useState(100);
  const [climbLog, setClimbLog] = useState("🧗 大鹏海蚀花岗岩崖壁（目标 30m），合理分配握力攀登！");

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  // Live wok heat oscillation while in Lingnan tab
  useEffect(() => {
    if (!open || tab !== "lingnan") return;
    const id = window.setInterval(() => {
      setWokHeat((h) => Math.max(20, Math.min(98, h + (Math.random() - 0.44) * 9)));
    }, 320);
    return () => window.clearInterval(id);
  }, [open, tab]);

  // Live golf swing cursor sweep
  useEffect(() => {
    if (!open || tab !== "companion_arena" || arenaMode !== "golf") return;
    let t = 0;
    const id = window.setInterval(() => {
      t += 0.14;
      setGolfCursor(Math.round(50 + Math.sin(t) * 46));
    }, 40);
    return () => window.clearInterval(id);
  }, [open, tab, arenaMode]);

  // Live 60fps Billiards canvas loop
  useEffect(() => {
    if (!open || tab !== "companion_arena" || arenaMode !== "billiards") return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.033, Math.max(0.004, (now - last) / 1000));
      last = now;
      const res = stepBilliardsPhysics(ballsRef.current, dt);
      if (res.pottedIds.length > 0) {
        const nextPotted = ballsRef.current.filter((b) => !b.isCue && b.potted).length;
        setPottedCount(nextPotted);
        onAdjustStats({
          money: res.pottedIds.length * 60,
          mood: 5,
          toast: nextPotted >= 6 ? "🎱 清台大满贯！额外奖金 +¥360！" : `🎱 漂亮进袋！+¥${res.pottedIds.length * 60}`,
        });
        if (nextPotted >= 6) {
          onAdjustStats({ money: 360, mood: 15 });
        }
      }
      const canvas = billiardCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          // Felt table + mahogany rails
          ctx.fillStyle = "#5c2d16";
          ctx.fillRect(0, 0, BILLIARD_TABLE_W, BILLIARD_TABLE_H);
          ctx.fillStyle = "#0f766e";
          ctx.fillRect(14, 14, BILLIARD_TABLE_W - 28, BILLIARD_TABLE_H - 28);
          ctx.strokeStyle = "rgba(255,255,255,0.22)";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(130, 14);
          ctx.lineTo(130, BILLIARD_TABLE_H - 14);
          ctx.stroke();

          // 6 pockets
          ctx.fillStyle = "#090d16";
          for (const p of BILLIARD_POCKETS) {
            ctx.beginPath();
            ctx.arc(p.x, p.y, 13, 0, Math.PI * 2);
            ctx.fill();
          }

          // Aim guide when stationary
          const cue = ballsRef.current[0];
          if (cue && !cue.potted && !res.moving) {
            const rad = (aimDeg * Math.PI) / 180;
            ctx.strokeStyle = "rgba(250, 204, 21, 0.72)";
            ctx.setLineDash([5, 5]);
            ctx.beginPath();
            ctx.moveTo(cue.x, cue.y);
            ctx.lineTo(cue.x + Math.cos(rad) * 140, cue.y + Math.sin(rad) * 140);
            ctx.stroke();
            ctx.setLineDash([]);
          }

          // Balls
          for (const b of ballsRef.current) {
            if (b.potted) continue;
            ctx.fillStyle = b.color;
            ctx.beginPath();
            ctx.arc(b.x, b.y, BILLIARD_BALL_R, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = "rgba(255,255,255,0.45)";
            ctx.lineWidth = 1;
            ctx.stroke();
            if (b.label) {
              ctx.fillStyle = b.color === "#facc15" ? "#0f172a" : "#ffffff";
              ctx.font = "bold 9px sans-serif";
              ctx.textAlign = "center";
              ctx.textBaseline = "middle";
              ctx.fillText(b.label, b.x, b.y + 0.5);
            }
          }
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [open, tab, arenaMode, aimDeg, onAdjustStats]);

  if (!open) return null;

  const updateGarage = (next: GarageState, toast?: string) => {
    setGarage(next);
    saveGarageState(next);
    onApplyGarageTuning(getActiveVehicleTuning(next));
    if (toast) onAdjustStats({ toast });
  };

  const activeTuning = getActiveVehicleTuning(garage);
  const martialSpec = LINGNAN_MARTIAL_CHALLENGES[martialIdx]!;

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9300,
        background: "rgba(5, 10, 22, 0.78)",
        backdropFilter: "blur(10px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 14,
        color: "#f8fafc",
        fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "min(1040px, 96vw)",
          maxHeight: "90vh",
          display: "flex",
          flexDirection: "column",
          borderRadius: 18,
          background: "linear-gradient(155deg, rgba(15,23,42,0.98), rgba(9,15,29,0.99))",
          border: "1px solid rgba(56,189,248,0.32)",
          boxShadow: "0 24px 70px rgba(0,0,0,0.65)",
          overflow: "hidden",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: "13px 18px",
            borderBottom: "1px solid rgba(148,163,184,0.18)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <div>
            <div style={{ fontSize: 16, fontWeight: 800, display: "flex", alignItems: "center", gap: 8 }}>
              <span>✨ 湾区全维度拓展玩法中心</span>
              <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 999, background: "rgba(250,204,21,0.18)", color: "#fde047" }}>
                余额 ¥{Math.round(money).toLocaleString()}
              </span>
            </div>
            <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 2 }}>
              街头竞速与 4S 改装 · 龙舟/咏春/下厨 · 街头奇遇与网红摄影 · 伴侣 3D 同行与台球/高尔夫/拳击/攀岩
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              padding: "6px 12px",
              borderRadius: 10,
              border: "1px solid rgba(148,163,184,0.3)",
              background: "rgba(30,41,59,0.85)",
              color: "#e2e8f0",
              cursor: "pointer",
              fontWeight: 700,
            }}
          >
            ✕ 关闭
          </button>
        </div>

        {/* 4 Category Tabs */}
        <div style={{ display: "flex", gap: 8, padding: "10px 18px", borderBottom: "1px solid rgba(148,163,184,0.14)", flexWrap: "wrap" }}>
          {(
            [
              { id: "racing", label: "🏎️ 竞速与 4S 改装" },
              { id: "lingnan", label: "🏮 龙舟·武馆·大排档下厨" },
              { id: "encounters", label: "📸 奇遇·摄影·健身医疗" },
              { id: "companion_arena", label: "💕 伴侣同行·台球/高尔夫/拳击/攀岩" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              style={{
                padding: "7px 14px",
                borderRadius: 10,
                border: tab === t.id ? "1px solid #38bdf8" : "1px solid rgba(148,163,184,0.22)",
                background: tab === t.id ? "rgba(14,165,233,0.22)" : "rgba(15,23,42,0.7)",
                color: tab === t.id ? "#e0f2fe" : "#cbd5e1",
                fontWeight: 700,
                fontSize: 13,
                cursor: "pointer",
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Scrollable Content */}
        <div style={{ padding: 18, overflowY: "auto", flex: 1 }}>
          {/* TAB 1: Racing & 4S Garage */}
          {tab === "racing" && (
            <div style={{ display: "grid", gap: 16 }}>
              <div>
                <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 8, color: "#38bdf8" }}>🏁 3D 街道竞速赛事（带 AI 对手、氮气加速、漂移计分）</div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 10 }}>
                  {GBA_RACE_CIRCUITS.map((c) => (
                    <div
                      key={c.id}
                      style={{
                        padding: 13,
                        borderRadius: 12,
                        background: "rgba(30,41,59,0.65)",
                        border: "1px solid rgba(56,189,248,0.22)",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span style={{ fontWeight: 800, fontSize: 14 }}>{c.name}</span>
                        <span style={{ fontSize: 11, color: "#fde047", fontWeight: 700 }}>奖金 ¥{c.prizeYuan}</span>
                      </div>
                      <div style={{ fontSize: 12, color: "#94a3b8", margin: "5px 0 10px" }}>{c.subtitle}</div>
                      <button
                        onClick={() => {
                          onStartRace(c.id);
                          onClose();
                        }}
                        style={{
                          width: "100%",
                          padding: "8px 10px",
                          borderRadius: 9,
                          border: "none",
                          background: "linear-gradient(90deg, #0284c7, #2563eb)",
                          color: "#fff",
                          fontWeight: 800,
                          cursor: "pointer",
                        }}
                      >
                        🚀 立即发车（自动上车）
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* 4S Garage & Tuning */}
              <div style={{ padding: 14, borderRadius: 14, background: "rgba(15,23,42,0.8)", border: "1px solid rgba(148,163,184,0.2)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                  <div style={{ fontSize: 14, fontWeight: 800, color: "#fbbf24" }}>
                    🔧 4S 店购车 & 私人改装车库（当前座驾：{activeTuning.carName} · 极速 ×{activeTuning.speedMul.toFixed(2)}）
                  </div>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <span style={{ fontSize: 12, color: "#94a3b8" }}>车漆涂装：</span>
                    {GARAGE_PAINTS.map((p) => (
                      <button
                        key={p.id}
                        title={p.name}
                        onClick={() => updateGarage({ ...garage, paintHex: p.hex }, `🎨 已喷涂「${p.name}」金属车漆！`)}
                        style={{
                          width: 22,
                          height: 22,
                          borderRadius: "50%",
                          background: p.hex,
                          border: garage.paintHex === p.hex ? "2px solid #fff" : "1px solid rgba(255,255,255,0.3)",
                          cursor: "pointer",
                        }}
                      />
                    ))}
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(185px, 1fr))", gap: 8, marginBottom: 12 }}>
                  {GBA_GARAGE_CARS.map((car) => {
                    const owned = garage.ownedCars.includes(car.id);
                    const selected = garage.selectedCarId === car.id;
                    return (
                      <div
                        key={car.id}
                        style={{
                          padding: 10,
                          borderRadius: 10,
                          background: selected ? "rgba(14,165,233,0.18)" : "rgba(30,41,59,0.55)",
                          border: selected ? "1px solid #38bdf8" : "1px solid rgba(148,163,184,0.18)",
                        }}
                      >
                        <div style={{ fontWeight: 700, fontSize: 13 }}>{car.icon} {car.name}</div>
                        <div style={{ fontSize: 11, color: "#94a3b8", margin: "3px 0 8px" }}>
                          {car.brand} · 速度 ×{car.baseSpeedMul.toFixed(2)}
                        </div>
                        {owned ? (
                          <button
                            onClick={() => updateGarage({ ...garage, selectedCarId: car.id }, `🚘 已切换座驾为「${car.name}」`)}
                            style={{
                              width: "100%",
                              padding: "5px 8px",
                              borderRadius: 7,
                              border: "none",
                              background: selected ? "#10b981" : "#334155",
                              color: "#fff",
                              fontWeight: 700,
                              fontSize: 12,
                              cursor: "pointer",
                            }}
                          >
                            {selected ? "✅ 当前驾驶" : "切换座驾"}
                          </button>
                        ) : (
                          <button
                            onClick={() => {
                              if (money < car.price) {
                                onAdjustStats({ toast: `余额不足！购买「${car.name}」需要 ¥${car.price}` });
                                return;
                              }
                              onAdjustStats({ money: -car.price, mood: 15, toast: `🎉 恭喜提车「${car.name}」！` });
                              updateGarage({
                                ...garage,
                                ownedCars: [...garage.ownedCars, car.id],
                                selectedCarId: car.id,
                                paintHex: car.defaultColor,
                              });
                            }}
                            style={{
                              width: "100%",
                              padding: "5px 8px",
                              borderRadius: 7,
                              border: "none",
                              background: "#f59e0b",
                              color: "#0f172a",
                              fontWeight: 800,
                              fontSize: 12,
                              cursor: "pointer",
                            }}
                          >
                            提车 ¥{car.price.toLocaleString()}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Performance Upgrades */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
                  {(
                    [
                      { key: "engineLv", label: "⚡ 涡轮引擎", cost: 900 },
                      { key: "handlingLv", label: "🛞 运动悬挂", cost: 750 },
                      { key: "nitroLv", label: "🔥 氮气气瓶", cost: 800 },
                    ] as const
                  ).map((u) => {
                    const lv = garage[u.key];
                    const nextCost = u.cost * lv;
                    return (
                      <button
                        key={u.key}
                        disabled={lv >= 3}
                        onClick={() => {
                          if (money < nextCost) {
                            onAdjustStats({ toast: `余额不足！升级需要 ¥${nextCost}` });
                            return;
                          }
                          onAdjustStats({ money: -nextCost, toast: `🔧 ${u.label} 已升级至 Lv.${lv + 1}！` });
                          updateGarage({ ...garage, [u.key]: lv + 1 });
                        }}
                        style={{
                          padding: "8px 10px",
                          borderRadius: 9,
                          border: "1px solid rgba(56,189,248,0.28)",
                          background: lv >= 3 ? "rgba(16,185,129,0.2)" : "rgba(30,41,59,0.75)",
                          color: "#f8fafc",
                          fontWeight: 700,
                          fontSize: 12,
                          cursor: lv >= 3 ? "default" : "pointer",
                        }}
                      >
                        {u.label} Lv.{lv}/3 {lv >= 3 ? "（已满级）" : `· 升级 ¥${nextCost}`}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: Lingnan Culture & Cooking */}
          {tab === "lingnan" && (
            <div style={{ display: "grid", gap: 14 }}>
              {/* 3D Dragon Boat */}
              <div
                style={{
                  padding: 14,
                  borderRadius: 12,
                  background: "linear-gradient(120deg, rgba(185,28,28,0.28), rgba(217,119,6,0.22))",
                  border: "1px solid rgba(250,204,21,0.35)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                  flexWrap: "wrap",
                }}
              >
                <div>
                  <div style={{ fontSize: 15, fontWeight: 800 }}>🐉 佛山叠滘 / 深圳湾 · 3D 端午龙舟竞渡</div>
                  <div style={{ fontSize: 12, color: "#fde68a", marginTop: 3 }}>
                    3D 实景雕花龙舟 + 2 支 AI 龙舟队同江竞速 · 随鼓点按 [空格] 完美合拍加速，冠军奖金 ¥1,200！
                  </div>
                </div>
                <button
                  onClick={() => {
                    onStartDragonBoat();
                    onClose();
                  }}
                  style={{
                    padding: "9px 18px",
                    borderRadius: 10,
                    border: "none",
                    background: "linear-gradient(90deg, #dc2626, #f59e0b)",
                    color: "#fff",
                    fontWeight: 800,
                    cursor: "pointer",
                  }}
                >
                  🥁 登舟开赛
                </button>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: 14 }}>
                {/* 🍜 Night Market Cooking */}
                <div style={{ padding: 14, borderRadius: 12, background: "rgba(30,41,59,0.65)", border: "1px solid rgba(249,115,22,0.3)" }}>
                  <div style={{ fontSize: 14, fontWeight: 800, color: "#fb923c", marginBottom: 8 }}>🍜 夜市大排档 · 亲自掌勺炒菜</div>
                  <div style={{ display: "flex", gap: 6, marginBottom: 10, flexWrap: "wrap" }}>
                    {GBA_COOKING_DISHES.map((d) => (
                      <button
                        key={d.id}
                        onClick={() => {
                          setCookingDish(d);
                          setCookStep(0);
                          setCookQuality(0);
                        }}
                        style={{
                          padding: "5px 9px",
                          borderRadius: 8,
                          border: cookingDish.id === d.id ? "1px solid #fb923c" : "1px solid rgba(148,163,184,0.2)",
                          background: cookingDish.id === d.id ? "rgba(249,115,22,0.22)" : "rgba(15,23,42,0.6)",
                          color: "#fff",
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {d.icon} {d.name}
                      </button>
                    ))}
                  </div>
                  <div style={{ fontSize: 12, color: "#cbd5e1", marginBottom: 6 }}>
                    步骤 {Math.min(cookStep + 1, cookingDish.steps.length)}/{cookingDish.steps.length}：<b>{cookingDish.steps[cookStep] ?? "准备出锅！"}</b>
                  </div>
                  <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>
                    实时锅温：{Math.round(wokHeat)}°（最佳镬气区：{cookingDish.sweetMin}°–{cookingDish.sweetMax}°）
                  </div>
                  <div style={{ height: 12, borderRadius: 99, background: "#0f172a", position: "relative", overflow: "hidden", marginBottom: 10 }}>
                    <div
                      style={{
                        position: "absolute",
                        left: `${cookingDish.sweetMin}%`,
                        width: `${cookingDish.sweetMax - cookingDish.sweetMin}%`,
                        top: 0,
                        bottom: 0,
                        background: "rgba(34,197,94,0.45)",
                      }}
                    />
                    <div
                      style={{
                        position: "absolute",
                        left: `${wokHeat}%`,
                        top: 0,
                        bottom: 0,
                        width: 6,
                        background: "#facc15",
                        transform: "translateX(-50%)",
                      }}
                    />
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      onClick={() => setWokHeat((h) => Math.min(96, h + 14))}
                      style={{ padding: "7px 10px", borderRadius: 8, border: "none", background: "#ea580c", color: "#fff", fontWeight: 700, cursor: "pointer" }}
                    >
                      🔥 加旺火
                    </button>
                    <button
                      onClick={() => {
                        const inSweet = wokHeat >= cookingDish.sweetMin && wokHeat <= cookingDish.sweetMax;
                        const gain = inSweet ? 25 : 14;
                        const nextQ = cookQuality + gain;
                        if (cookStep + 1 >= cookingDish.steps.length) {
                          const tier = nextQ >= 88 ? "米其林三星" : nextQ >= 65 ? "老字号大厨" : "街头美味";
                          const bonus = nextQ >= 88 ? 1.35 : nextQ >= 65 ? 1.0 : 0.75;
                          const earn = Math.round(cookingDish.sellPrice * bonus);
                          onAdjustStats({
                            money: earn,
                            mood: cookingDish.moodRestore,
                            energy: 15,
                            toast: `${cookingDish.icon} 「${cookingDish.name}」出锅！评级【${tier}】，卖给食客赚取 +¥${earn}！`,
                          });
                          setCookStep(0);
                          setCookQuality(0);
                        } else {
                          setCookStep(cookStep + 1);
                          setCookQuality(nextQ);
                        }
                      }}
                      style={{ flex: 1, padding: "7px 10px", borderRadius: 8, border: "none", background: "#10b981", color: "#fff", fontWeight: 800, cursor: "pointer" }}
                    >
                      🍳 颠勺翻炒（{wokHeat >= cookingDish.sweetMin && wokHeat <= cookingDish.sweetMax ? "🔥 镬气正好！" : "等锅温进绿区"}）
                    </button>
                  </div>
                </div>

                {/* 🦁 Martial Arts & Lion Dance */}
                <div style={{ padding: 14, borderRadius: 12, background: "rgba(30,41,59,0.65)", border: "1px solid rgba(250,204,21,0.3)" }}>
                  <div style={{ fontSize: 14, fontWeight: 800, color: "#fde047", marginBottom: 8 }}>🦁 佛山功夫武馆 & 梅花桩醒狮</div>
                  <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
                    {LINGNAN_MARTIAL_CHALLENGES.map((m, idx) => (
                      <button
                        key={m.id}
                        onClick={() => {
                          setMartialIdx(idx);
                          setMartialStep(0);
                          setMartialHits(0);
                        }}
                        style={{
                          padding: "5px 9px",
                          borderRadius: 8,
                          border: martialIdx === idx ? "1px solid #facc15" : "1px solid rgba(148,163,184,0.2)",
                          background: martialIdx === idx ? "rgba(250,204,21,0.2)" : "rgba(15,23,42,0.6)",
                          color: "#fff",
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {m.icon} {m.name.split("·")[0]}
                      </button>
                    ))}
                  </div>
                  <div style={{ padding: 10, borderRadius: 10, background: "rgba(15,23,42,0.75)", marginBottom: 10 }}>
                    <div style={{ fontSize: 12, color: "#94a3b8" }}>{martialSpec.venue} · 第 {martialStep + 1}/{martialSpec.moves.length} 招</div>
                    <div style={{ fontSize: 14, fontWeight: 800, color: "#fde047", marginTop: 3 }}>
                      ⚡ {martialSpec.moves[martialStep]?.prompt} → 建议招式：【{martialSpec.moves[martialStep]?.label}】
                    </div>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
                    {(
                      [
                        { action: "strike", label: "👊 寸劲/吐福" },
                        { action: "block", label: "🛡️ 摊手/稳桩" },
                        { action: "leap", label: "🦅 腾挪/采青" },
                      ] as const
                    ).map((btn) => (
                      <button
                        key={btn.action}
                        onClick={() => {
                          const target = martialSpec.moves[martialStep];
                          const hit = target?.action === btn.action;
                          const nextHits = martialHits + (hit ? 1 : 0);
                          if (martialStep + 1 >= martialSpec.moves.length) {
                            const prize = Math.round(martialSpec.rewardYuan * (0.4 + (nextHits / martialSpec.moves.length) * 0.6));
                            onAdjustStats({
                              money: prize,
                              mood: 16,
                              toast: `${martialSpec.icon} 完成「${martialSpec.name}」！完美拆招 ${nextHits}/${martialSpec.moves.length}，赢得武馆赏金 +¥${prize}！`,
                            });
                            setMartialStep(0);
                            setMartialHits(0);
                          } else {
                            setMartialStep(martialStep + 1);
                            setMartialHits(nextHits);
                          }
                        }}
                        style={{
                          padding: "8px 6px",
                          borderRadius: 8,
                          border: "none",
                          background: "#334155",
                          color: "#fff",
                          fontWeight: 700,
                          fontSize: 12,
                          cursor: "pointer",
                        }}
                      >
                        {btn.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: Street Encounters, Camera Vlog, Gym & Hospital */}
          {tab === "encounters" && (
            <div style={{ display: "grid", gap: 14 }}>
              <div>
                <div style={{ fontSize: 14, fontWeight: 800, color: "#38bdf8", marginBottom: 8 }}>
                  ⚡ 街头动态奇遇（在当前 3D 街道实景生成光柱信标，赶到按 [F] 施援领赏）
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 8 }}>
                  {GBA_STREET_ENCOUNTERS.map((e) => (
                    <div key={e.id} style={{ padding: 11, borderRadius: 11, background: "rgba(30,41,59,0.65)", border: "1px solid rgba(56,189,248,0.22)" }}>
                      <div style={{ fontWeight: 800, fontSize: 13 }}>{e.icon} {e.title}</div>
                      <div style={{ fontSize: 11, color: "#94a3b8", margin: "4px 0 8px" }}>{e.desc}</div>
                      <button
                        onClick={() => {
                          onSpawnEncounter(e.id);
                          onClose();
                        }}
                        style={{ width: "100%", padding: "6px 8px", borderRadius: 8, border: "none", background: "#0284c7", color: "#fff", fontWeight: 700, fontSize: 12, cursor: "pointer" }}
                      >
                        立即触发（奖 ¥{e.rewardYuan}）
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 14 }}>
                {/* 📸 Camera Vlog */}
                <div style={{ padding: 14, borderRadius: 12, background: "rgba(30,41,59,0.65)", border: "1px solid rgba(168,85,247,0.35)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                    <div style={{ fontSize: 14, fontWeight: 800, color: "#c084fc" }}>📸 湾区实景摄影 & 网红自媒体</div>
                    <span style={{ fontSize: 12, color: "#fde047", fontWeight: 700 }}>粉丝 {vlog.followers.toLocaleString()}</span>
                  </div>
                  <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 10 }}>
                    一键截取当前 3D 实时画面自动构图打分，发布至「湾区动态」涨粉并赚取商单分成！
                  </div>
                  <button
                    onClick={() => {
                      const res = captureAndPublishVlog(vlog, cityLabel, weatherLabel, hourLabel, getWebGLCanvas());
                      setVlog(res.next);
                      onAdjustStats({ money: res.post.adRevenue, mood: 12, toast: res.toast });
                    }}
                    style={{
                      width: "100%",
                      padding: "9px 12px",
                      borderRadius: 10,
                      border: "none",
                      background: "linear-gradient(90deg, #9333ea, #ec4899)",
                      color: "#fff",
                      fontWeight: 800,
                      cursor: "pointer",
                      marginBottom: 10,
                    }}
                  >
                    📷 咔嚓！实景取景拍照并发布动态
                  </button>
                  {vlog.posts.length > 0 && (
                    <div style={{ display: "grid", gap: 6, maxHeight: 150, overflowY: "auto" }}>
                      {vlog.posts.slice(0, 3).map((p) => (
                        <div key={p.id} style={{ display: "flex", gap: 8, alignItems: "center", padding: 6, borderRadius: 8, background: "rgba(15,23,42,0.75)" }}>
                          {p.thumbnailDataUrl && (
                            <img src={p.thumbnailDataUrl} alt="vlog" style={{ width: 58, height: 38, objectFit: "cover", borderRadius: 6 }} />
                          )}
                          <div style={{ fontSize: 11, flex: 1 }}>
                            <div style={{ fontWeight: 700 }}>{p.caption}</div>
                            <div style={{ color: "#94a3b8" }}>构图 {p.score} 分 · ❤️ {p.likes} · 商单 +¥{p.adRevenue}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 🏋️ Gym & 🏥 Hospital */}
                <div style={{ padding: 14, borderRadius: 12, background: "rgba(30,41,59,0.65)", border: "1px solid rgba(16,185,129,0.35)", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 10 }}>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 800, color: "#34d399", marginBottom: 6 }}>
                      🏋️ 健身房撸铁（体能 Lv.{vlog.athleticLv} · 已练 {vlog.gymSessions} 次）
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
                      {["🏋️ 卧推增肌", "🏃 跑步燃脂", "🦵 深蹲爆发"].map((ex) => (
                        <button
                          key={ex}
                          onClick={() => {
                            const nextSessions = vlog.gymSessions + 1;
                            const nextLv = 1 + Math.floor(nextSessions / 3);
                            const next = { ...vlog, gymSessions: nextSessions, athleticLv: nextLv, maxStaminaBonus: nextLv * 10 };
                            setVlog(next);
                            saveVlogAndFitnessState(next);
                            onAdjustStats({ energy: -10, mood: 14, hp: 8, toast: `${ex} 完成！体能等级 Lv.${nextLv}，心情 +14，生命 +8！` });
                          }}
                          style={{ padding: "8px 6px", borderRadius: 8, border: "none", background: "#059669", color: "#fff", fontWeight: 700, fontSize: 12, cursor: "pointer" }}
                        >
                          {ex}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div style={{ borderTop: "1px solid rgba(148,163,184,0.2)", paddingTop: 10 }}>
                    <div style={{ fontSize: 14, fontWeight: 800, color: "#f87171", marginBottom: 6 }}>🏥 湾区三甲医院 · 急诊与体检</div>
                    <button
                      onClick={() => {
                        if (money < 80) {
                          onAdjustStats({ toast: "挂号急诊需要 ¥80！" });
                          return;
                        }
                        const next = { ...vlog, hospitalVisits: vlog.hospitalVisits + 1 };
                        setVlog(next);
                        saveVlogAndFitnessState(next);
                        onAdjustStats({ money: -80, hp: 100, energy: 50, mood: 15, toast: "🏥 三甲急诊治疗完成！生命恢复满格、精力 +50！" });
                      }}
                      style={{ width: "100%", padding: "8px 10px", borderRadius: 9, border: "none", background: "#dc2626", color: "#fff", fontWeight: 800, cursor: "pointer" }}
                    >
                      🩺 急诊满血恢复 + 全面体检（¥80）
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: 3D Companion & Billiards / Golf / Boxing / Climbing */}
          {tab === "companion_arena" && (
            <div style={{ display: "grid", gap: 14 }}>
              {/* 💕 3D Companion Summon */}
              <div style={{ padding: 13, borderRadius: 12, background: "rgba(190,24,93,0.18)", border: "1px solid rgba(244,114,182,0.35)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, flexWrap: "wrap", gap: 8 }}>
                  <div style={{ fontSize: 14, fontWeight: 800, color: "#f9a8d4" }}>💕 伴侣 3D 实体同行（真实人物随行逛街，靠近按 [F] 甜蜜互动）</div>
                  {activeCompanionId && (
                    <button
                      onClick={() => onDismissCompanion()}
                      style={{ padding: "4px 10px", borderRadius: 8, border: "1px solid rgba(244,114,182,0.45)", background: "rgba(15,23,42,0.7)", color: "#fbcfe8", fontSize: 12, cursor: "pointer" }}
                    >
                      👋 暂别伴侣
                    </button>
                  )}
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 8 }}>
                  {GBA_COMPANIONS.map((c) => {
                    const isHere = activeCompanionId === c.id;
                    return (
                      <button
                        key={c.id}
                        onClick={() => {
                          onSummonCompanion(c.id);
                          onClose();
                        }}
                        style={{
                          textAlign: "left",
                          padding: "8px 10px",
                          borderRadius: 10,
                          border: isHere ? "1px solid #f472b6" : "1px solid rgba(244,114,182,0.22)",
                          background: isHere ? "rgba(236,72,153,0.28)" : "rgba(15,23,42,0.72)",
                          color: "#fff",
                          cursor: "pointer",
                        }}
                      >
                        <div style={{ fontWeight: 800, fontSize: 13 }}>{c.avatar} {c.name} {isHere ? "· 同行中" : ""}</div>
                        <div style={{ fontSize: 11, color: "#fbcfe8" }}>{c.city} · {c.role}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 4 Precision Sports Sub-Tabs */}
              <div style={{ padding: 14, borderRadius: 12, background: "rgba(30,41,59,0.68)", border: "1px solid rgba(56,189,248,0.25)" }}>
                <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
                  {(
                    [
                      { id: "billiards", label: "🎱 斯诺克/中式台球" },
                      { id: "golf", label: "⛳ 海景高尔夫挥杆" },
                      { id: "boxing", label: "🥊 拳击/MMA 擂台赛" },
                      { id: "climbing", label: "🧗 大鹏崖壁攀岩" },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      onClick={() => setArenaMode(m.id)}
                      style={{
                        padding: "6px 12px",
                        borderRadius: 8,
                        border: arenaMode === m.id ? "1px solid #38bdf8" : "1px solid rgba(148,163,184,0.22)",
                        background: arenaMode === m.id ? "rgba(14,165,233,0.24)" : "rgba(15,23,42,0.7)",
                        color: "#fff",
                        fontWeight: 700,
                        fontSize: 12,
                        cursor: "pointer",
                      }}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                {/* 🎱 Billiards */}
                {arenaMode === "billiards" && (
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
                    <canvas
                      ref={billiardCanvasRef}
                      width={BILLIARD_TABLE_W}
                      height={BILLIARD_TABLE_H}
                      style={{ width: "min(520px, 100%)", borderRadius: 10, border: "2px solid #78350f" }}
                    />
                    <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", justifyContent: "center" }}>
                      <label style={{ fontSize: 12 }}>
                        瞄准角度 {aimDeg}°
                        <input type="range" min={-180} max={180} value={aimDeg} onChange={(e) => setAimDeg(Number(e.target.value))} style={{ marginLeft: 6 }} />
                      </label>
                      <label style={{ fontSize: 12 }}>
                        击球力度 {shotPower}%
                        <input type="range" min={20} max={100} value={shotPower} onChange={(e) => setShotPower(Number(e.target.value))} style={{ marginLeft: 6 }} />
                      </label>
                      <button
                        onClick={() => {
                          const cue = ballsRef.current[0];
                          if (!cue) return;
                          const rad = (aimDeg * Math.PI) / 180;
                          const spd = shotPower * 5.2;
                          cue.vx = Math.cos(rad) * spd;
                          cue.vy = Math.sin(rad) * spd;
                        }}
                        style={{ padding: "7px 14px", borderRadius: 8, border: "none", background: "#10b981", color: "#fff", fontWeight: 800, cursor: "pointer" }}
                      >
                        🎱 出杆击球（已进 {pottedCount}/6）
                      </button>
                      <button
                        onClick={() => {
                          ballsRef.current = createInitialBilliardBalls();
                          setPottedCount(0);
                        }}
                        style={{ padding: "7px 10px", borderRadius: 8, border: "1px solid #475569", background: "transparent", color: "#cbd5e1", fontSize: 12, cursor: "pointer" }}
                      >
                        重新摆球
                      </button>
                    </div>
                  </div>
                )}

                {/* ⛳ Golf */}
                {arenaMode === "golf" && (
                  <div style={{ display: "grid", gap: 10 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                      <span>⛳ 距球洞：<b>{golfDist} 码</b>（Par 4 · 第 {golfStrokes} 杆）</span>
                      <span>🌬️ 海风：{golfWind > 0 ? `顺风 +${golfWind}` : `逆风 ${golfWind}`} 码</span>
                    </div>
                    <div style={{ height: 16, borderRadius: 99, background: "#0f172a", position: "relative", overflow: "hidden" }}>
                      <div style={{ position: "absolute", left: "40%", width: "20%", top: 0, bottom: 0, background: "rgba(34,197,94,0.5)" }} />
                      <div style={{ position: "absolute", left: `${golfCursor}%`, top: 0, bottom: 0, width: 8, background: "#facc15", transform: "translateX(-50%)" }} />
                    </div>
                    <div style={{ fontSize: 12, color: "#cbd5e1" }}>{golfMsg}</div>
                    <div style={{ display: "flex", gap: 8 }}>
                      <button
                        onClick={() => {
                          const err = Math.abs(golfCursor - 50);
                          const power = golfDist > 80 ? 88 : 65;
                          const r = evaluateGolfShot(power, err, golfDist, golfWind);
                          const nextStrokes = golfStrokes + 1;
                          setGolfStrokes(nextStrokes);
                          setGolfDist(r.newRemainingYards);
                          setGolfMsg(`${r.label} 飞行 ${r.carryYards} 码，剩余 ${r.newRemainingYards} 码！`);
                          if (r.newRemainingYards === 0) {
                            const prize = nextStrokes <= 3 ? 680 : nextStrokes === 4 ? 420 : 220;
                            onAdjustStats({ money: prize, mood: 20, toast: `⛳ ${nextStrokes} 杆进洞！赢得高尔夫奖金 +¥${prize}！` });
                          }
                        }}
                        disabled={golfDist === 0}
                        style={{ padding: "8px 16px", borderRadius: 8, border: "none", background: "#16a34a", color: "#fff", fontWeight: 800, cursor: "pointer" }}
                      >
                        🏌️ 挥杆击球
                      </button>
                      <button
                        onClick={() => {
                          setGolfDist(180 + Math.floor(Math.random() * 90));
                          setGolfStrokes(0);
                          setGolfWind(Math.floor(Math.random() * 17) - 8);
                          setGolfMsg("已开新球洞！瞄准绿区挥杆！");
                        }}
                        style={{ padding: "8px 12px", borderRadius: 8, border: "1px solid #475569", background: "transparent", color: "#cbd5e1", cursor: "pointer" }}
                      >
                        下一洞
                      </button>
                    </div>
                  </div>
                )}

                {/* 🥊 Boxing */}
                {arenaMode === "boxing" && (
                  <div style={{ display: "grid", gap: 10 }}>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, fontSize: 13 }}>
                      <div>我方 HP: <b>{boxPlayerHp}</b> · 体力: <b>{boxStamina}</b></div>
                      <div style={{ textAlign: "right" }}>湾区拳王 AI HP: <b>{boxAiHp}</b></div>
                    </div>
                    <div style={{ fontSize: 12, color: "#fde047", padding: 8, borderRadius: 8, background: "rgba(15,23,42,0.75)" }}>{boxLog}</div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      {(
                        [
                          { id: "jab", label: "🥊 刺拳快攻 (-10体)", dmg: 14, cost: 10 },
                          { id: "hook", label: "💥 摆拳重击 (-24体)", dmg: 28, cost: 24 },
                          { id: "guard", label: "🛡️ 抱架闪避 (+26体)", dmg: 6, cost: -26 },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          disabled={boxPlayerHp <= 0 || boxAiHp <= 0}
                          onClick={() => {
                            if (m.cost > 0 && boxStamina < m.cost) {
                              setBoxLog("体力不足！先用抱架闪避恢复体力！");
                              return;
                            }
                            const nextStam = Math.max(0, Math.min(100, boxStamina - m.cost));
                            const nextAi = Math.max(0, boxAiHp - m.dmg);
                            const aiCounter = m.id === "guard" ? 3 : 8 + Math.floor(Math.random() * 11);
                            const nextPl = nextAi <= 0 ? boxPlayerHp : Math.max(0, boxPlayerHp - aiCounter);
                            setBoxStamina(nextStam);
                            setBoxAiHp(nextAi);
                            setBoxPlayerHp(nextPl);
                            if (nextAi <= 0) {
                              setBoxLog("🏆 KO！你击败了湾区拳王，赢得金腰带奖金 +¥780！");
                              onAdjustStats({ money: 780, mood: 22, toast: "🥊 擂台 KO 夺冠！赢得奖金 +¥780！" });
                            } else if (nextPl <= 0) {
                              setBoxLog("😵 被对手重拳击倒！点击重赛再来一局！");
                            } else {
                              setBoxLog(`你使出「${m.label.split(" ")[1]}」造成 ${m.dmg} 伤害，对手反击 ${aiCounter} 伤害！`);
                            }
                          }}
                          style={{ padding: "8px 12px", borderRadius: 8, border: "none", background: m.id === "hook" ? "#dc2626" : m.id === "guard" ? "#0284c7" : "#f59e0b", color: "#fff", fontWeight: 800, cursor: "pointer" }}
                        >
                          {m.label}
                        </button>
                      ))}
                      <button
                        onClick={() => {
                          setBoxPlayerHp(100);
                          setBoxAiHp(100);
                          setBoxStamina(100);
                          setBoxLog("🔔 新一回合擂台赛开始！");
                        }}
                        style={{ padding: "8px 12px", borderRadius: 8, border: "1px solid #475569", background: "transparent", color: "#cbd5e1", cursor: "pointer" }}
                      >
                        重赛
                      </button>
                    </div>
                  </div>
                )}

                {/* 🧗 Rock Climbing */}
                {arenaMode === "climbing" && (
                  <div style={{ display: "grid", gap: 10 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                      <span>🧗 攀爬高度：<b>{climbHeight} / 30 m</b></span>
                      <span>✋ 剩余握力：<b>{climbGrip}%</b></span>
                    </div>
                    <div style={{ height: 12, borderRadius: 99, background: "#0f172a", overflow: "hidden" }}>
                      <div style={{ width: `${Math.min(100, (climbHeight / 30) * 100)}%`, height: "100%", background: "linear-gradient(90deg, #0ea5e9, #10b981)" }} />
                    </div>
                    <div style={{ fontSize: 12, color: "#cbd5e1" }}>{climbLog}</div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <button
                        disabled={climbHeight >= 30}
                        onClick={() => {
                          if (climbGrip < 14) {
                            setClimbLog("✋ 握力快耗尽了！先抹镁粉稳住呼吸！");
                            return;
                          }
                          const nh = Math.min(30, climbHeight + 4);
                          setClimbHeight(nh);
                          setClimbGrip((g) => Math.max(0, g - 14));
                          if (nh >= 30) {
                            setClimbLog("🏔️ 登顶成功！俯瞰大鹏海湾壮丽全景！");
                            onAdjustStats({ money: 560, mood: 24, toast: "🧗 崖壁攀岩登顶成功！赢得极限奖金 +¥560！" });
                          } else {
                            setClimbLog("🧗 稳抓岩点向上推进 +4m！");
                          }
                        }}
                        style={{ padding: "8px 14px", borderRadius: 8, border: "none", background: "#0284c7", color: "#fff", fontWeight: 800, cursor: "pointer" }}
                      >
                        🧗 稳步攀爬 (+4m / -14握力)
                      </button>
                      <button
                        disabled={climbHeight >= 30}
                        onClick={() => {
                          if (climbGrip < 28) {
                            setClimbLog("✋ 握力不足以动态飞跃，先抹镁粉恢复！");
                            return;
                          }
                          const nh = Math.min(30, climbHeight + 8);
                          setClimbHeight(nh);
                          setClimbGrip((g) => Math.max(0, g - 28));
                          if (nh >= 30) {
                            setClimbLog("🏔️ 动态飞跃登顶！太帅了！");
                            onAdjustStats({ money: 680, mood: 28, toast: "🧗 动态飞跃登顶崖壁！奖金 +¥680！" });
                          } else {
                            setClimbLog("⚡ 动态飞跃抓住高岩点 +8m！");
                          }
                        }}
                        style={{ padding: "8px 14px", borderRadius: 8, border: "none", background: "#f59e0b", color: "#0f172a", fontWeight: 800, cursor: "pointer" }}
                      >
                        ⚡ 动态飞跃 (+8m / -28握力)
                      </button>
                      <button
                        onClick={() => {
                          setClimbGrip((g) => Math.min(100, g + 32));
                          setClimbLog("🤍 抹镁粉调整呼吸，握力恢复 +32%！");
                        }}
                        style={{ padding: "8px 12px", borderRadius: 8, border: "none", background: "#10b981", color: "#fff", fontWeight: 700, cursor: "pointer" }}
                      >
                        🤍 抹镁粉回握力
                      </button>
                      <button
                        onClick={() => {
                          setClimbHeight(0);
                          setClimbGrip(100);
                          setClimbLog("🧗 已回到崖底，重新挑战！");
                        }}
                        style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #475569", background: "transparent", color: "#cbd5e1", cursor: "pointer" }}
                      >
                        重攀
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
