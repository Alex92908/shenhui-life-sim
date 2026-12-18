import React, { lazy, Suspense, useEffect, useMemo, useState } from "react";

const TableGameStage = lazy(() => import("./TableGameStage").then(({ TableGameStage }) => ({ default: TableGameStage })));
import { GBA_HOT_SPRINGS, type HotSpringPoolId } from "../gameplay/viral3DModes";
import {
  actHoldemPlayer,
  bidDouDizhuLandlord,
  classifyDouDizhuCombo,
  createDouDizhuGame,
  createHoldemTable,
  createShuffledDeck,
  GBA_STREAM_PRODUCTS,
  passDouDizhuTurn,
  playDouDizhuCards,
  scoreBlackjackHand,
  STREAM_DANMAKU_POOL,
  suggestDouDizhuHint,
  type DouDizhuState,
  type HoldemTableState,
  type PlayingCard,
} from "../gameplay/viralCardsAndStream";
import {
  playBombBlast,
  playCardSnap,
  playChipClink,
  playClubBeat,
  playWinFanfare,
} from "../audio/gameFeelAudio";
import {
  evaluateTimingBar,
  generateAssemblyPart,
  generateExpressParcel,
  PARCEL_REGIONS,
  STREAM_QA_EVENTS,
  type AssemblyPart,
  type ExpressParcel,
  type ParcelRegion,
} from "../gameplay/realInteractiveMinigames";
import {
  computeSanheRank,
  GBA_COLLECTIBLE_PETS,
  LINGNAN_CROPS,
  loadFarmState,
  loadPetRoster,
  loadSanheState,
  saveFarmState,
  savePetRoster,
  saveSanheState,
  type FarmState,
  type PetRosterState,
  type SanheState,
} from "../gameplay/farmAndPetsEngine";

export type ViralHubTab = "action3d" | "cards" | "livestream" | "farm_pets" | "sanhe";

export interface GbaViralPlayHubModalProps {
  open: boolean;
  initialTab?: ViralHubTab;
  money: number;
  energy: number;
  onAdjustStats: (delta: { money?: number; mood?: number; energy?: number; hp?: number; toast?: string }) => void;
  onStartRaid: () => void;
  onStartParkour: () => void;
  onStartRafting: () => void;
  onEnterHotSpring: (poolId: HotSpringPoolId) => void;
  onClose: () => void;
}

export const GbaViralPlayHubModal: React.FC<GbaViralPlayHubModalProps> = ({
  open,
  initialTab = "action3d",
  money,
  energy,
  onAdjustStats,
  onStartRaid,
  onStartParkour,
  onStartRafting,
  onEnterHotSpring,
  onClose,
}) => {
  const [tab, setTab] = useState<ViralHubTab>(initialTab);

  // 🃏 Card Games State
  const [cardGame, setCardGame] = useState<"doudizhu" | "blackjack" | "holdem">("doudizhu");

  // 欢乐斗地主 (真实3人54张牌+叫地主+全牌型)
  const [ddz, setDdz] = useState<DouDizhuState>(() => createDouDizhuGame());
  const [ddzSelected, setDdzSelected] = useState<number[]>([]);

  // 澳门 21 点 (庄家起手1明1暗 + 双倍下注 Double Down)
  const [bjDeck, setBjDeck] = useState<PlayingCard[]>(() => createShuffledDeck(false));
  const [bjPlayer, setBjPlayer] = useState<PlayingCard[]>([]);
  const [bjDealer, setBjDealer] = useState<PlayingCard[]>([]);
  const [bjBet, setBjBet] = useState(150);
  const [bjActive, setBjActive] = useState(false);
  const [bjLog, setBjLog] = useState("♠️ 澳门 21 点（庄家1明1暗 + 双倍下注）：点击「下注 ¥150 发牌」！ ");

  // 澳门德州扑克 (真实4人绿呢牌桌 · 单副52张牌 · 四街下注)
  const [holdem, setHoldem] = useState<HoldemTableState | null>(null);

  const cardTableFrame = useMemo(() => {
    const piece = (card: PlayingCard) => ({ label: `${card.rank}${card.suit}`, color: card.red ? "#b91c1c" : "#192234" });
    if (cardGame === "doudizhu") {
      return {
        hands: ddz.seats.map((seat, i) => seat.hand.map((card) => i === 0 ? piece(card) : null)),
        played: ddz.tableCombo?.cards.map(piece) ?? [],
        movingSeat: ddz.tableOwner ?? 0,
      };
    }
    if (cardGame === "blackjack") {
      return {
        hands: [bjPlayer.map(piece), bjDealer.map((card, i) => i === 1 && bjActive ? null : piece(card))],
        played: bjPlayer.slice(-1).map(piece),
        movingSeat: 1,
      };
    }
    return {
      hands: holdem?.seats.map((seat, i) => seat.hole.map((card) => i === 0 || holdem.stage === "showdown" ? piece(card) : null)) ?? [[], [], [], []],
      played: holdem?.board.map(piece) ?? [],
      movingSeat: 2,
    };
  }, [cardGame, ddz, bjPlayer, bjDealer, bjActive, holdem]);

  // 🎙️ Livestream 30s Real-Time PK State
  const [streamProdIdx, setStreamProdIdx] = useState(0);
  const [viewers, setViewers] = useState(320);
  const [gmv, setGmv] = useState(0);
  const [pkMyScore, setPkMyScore] = useState(50);
  const [pkRivalScore, setPkRivalScore] = useState(50);
  const [pkSecLeft, setPkSecLeft] = useState(0);
  const [pkSurgeSec, setPkSurgeSec] = useState(0);
  const [pkQaIdx, setPkQaIdx] = useState<number | null>(null);
  const [danmaku, setDanmaku] = useState<string[]>([STREAM_DANMAKU_POOL[0]!, STREAM_DANMAKU_POOL[1]!]);

  // 🌾 Farm & 🐾 Pets Interactive Timing State
  const [farm, setFarm] = useState<FarmState>(() => loadFarmState());
  const [selectedCropId, setSelectedCropId] = useState(LINGNAN_CROPS[0]!.id);
  const [pets, setPets] = useState<PetRosterState>(() => loadPetRoster());
  const [petLog, setPetLog] = useState("🐾 点击「公园偶遇捕获」进入时机捕获环，或开启「跨栏敏捷赛」！");
  const [petMini, setPetMini] = useState<{
    mode: "capture" | "agility";
    targetPet: (typeof GBA_COLLECTIBLE_PETS)[number];
    round: number;
    maxRounds: number;
    score: number;
  } | null>(null);
  const [petBarPos, setPetBarPos] = useState(50);

  // 🏮 三和大神 Interactive Day-Labor Shift State
  const [sanhe, setSanhe] = useState<SanheState>(() => loadSanheState());
  const [sanheShift, setSanheShift] = useState<{
    kind: "factory" | "parcel";
    done: number;
    total: number;
    correct: number;
    part?: AssemblyPart;
    parcel?: ExpressParcel;
    log: string;
  } | null>(null);

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  // Live 30s PK countdown + rival streamer score climbing + random Q&A events
  useEffect(() => {
    if (!open || tab !== "livestream" || pkSecLeft <= 0) return;
    const id = window.setInterval(() => {
      setPkSecLeft((s) => {
        if (s <= 1) {
          const win = pkMyScore >= pkRivalScore;
          const prize = win ? 560 : 120;
          onAdjustStats({
            money: prize,
            mood: win ? 18 : 4,
            toast: win ? `🏆 30秒实时连麦 PK 完胜（${pkMyScore} vs ${pkRivalScore}）！嘉年华赏金 +¥${prize}！` : `⚔️ 连麦 PK 惜败（${pkMyScore} vs ${pkRivalScore}），安慰赏 +¥${prize}`,
          });
          setPkQaIdx(null);
          return 0;
        }
        return s - 1;
      });
      setPkSurgeSec((s) => Math.max(0, s - 1));
      setPkRivalScore((r) => r + 4 + Math.floor(Math.random() * 5));
      if (Math.random() < 0.25) {
        setPkQaIdx((cur) => (cur === null ? Math.floor(Math.random() * STREAM_QA_EVENTS.length) : cur));
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [open, tab, pkSecLeft, pkMyScore, pkRivalScore]);

  // Pet capture / agility timing bar animation
  useEffect(() => {
    if (!open || !petMini) return;
    let raf = 0;
    const t0 = performance.now();
    const spd = petMini.mode === "agility" ? 0.0046 : 0.0036;
    const tick = (now: number) => {
      setPetBarPos(50 + Math.sin((now - t0) * spd) * 48);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [open, petMini?.mode, petMini?.round]);

  // Live danmaku feed when in livestream tab
  useEffect(() => {
    if (!open || tab !== "livestream") return;
    const id = window.setInterval(() => {
      const msg = STREAM_DANMAKU_POOL[Math.floor(Math.random() * STREAM_DANMAKU_POOL.length)]!;
      setDanmaku((prev) => [msg, ...prev].slice(0, 5));
      setViewers((v) => Math.max(120, v + Math.floor(Math.random() * 60) - 18));
    }, 2200);
    return () => window.clearInterval(id);
  }, [open, tab]);

  if (!open) return null;

  const updateFarm = (next: FarmState) => {
    setFarm(next);
    saveFarmState(next);
  };
  const updatePets = (next: PetRosterState) => {
    setPets(next);
    savePetRoster(next);
  };
  const updateSanhe = (partial: Partial<Omit<SanheState, "rank">>, nextMoney: number) => {
    const base = { ...sanhe, ...partial };
    const next: SanheState = { ...base, rank: computeSanheRank(base, nextMoney) };
    setSanhe(next);
    saveSanheState(next);
  };

  const renderCardBadge = (c: PlayingCard, key: string | number, onClick?: () => void) => (
    <button
      key={key}
      type="button"
      onClick={onClick}
      style={{
        padding: "8px 10px",
        minWidth: 44,
        borderRadius: 8,
        border: "1px solid #cbd5e1",
        background: "#f8fafc",
        color: c.red ? "#dc2626" : "#0f172a",
        fontWeight: 900,
        fontSize: 14,
        cursor: onClick ? "pointer" : "default",
        boxShadow: "0 2px 6px rgba(0,0,0,0.3)",
      }}
    >
      {c.suit}{c.rank}
    </button>
  );

  const activeProd = GBA_STREAM_PRODUCTS[streamProdIdx]!;

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9350,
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
          width: "min(1060px, 96vw)",
          maxHeight: "90vh",
          display: "flex",
          flexDirection: "column",
          borderRadius: 18,
          background: "linear-gradient(155deg, rgba(15,23,42,0.98), rgba(9,15,29,0.99))",
          border: "1px solid rgba(249,115,22,0.38)",
          boxShadow: "0 24px 70px rgba(0,0,0,0.68)",
          overflow: "hidden",
        }}
      >
        {/* Header */}
        <div style={{ padding: "13px 18px", borderBottom: "1px solid rgba(148,163,184,0.18)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 800, display: "flex", alignItems: "center", gap: 8 }}>
              <span>🔥 湾区爆款玩法中心（全网热游 + 广东特色）</span>
              <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 999, background: "rgba(250,204,21,0.18)", color: "#fde047" }}>
                余额 ¥{Math.round(money).toLocaleString()} · 精力 {Math.round(energy)}
              </span>
            </div>
            <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 2 }}>
              搜打撤 · 高空跑酷 · 清远漂流 · 广东温泉 · 斗地主/21点/德州 · 直播带货PK · 岭南种菜/萌宠 · 三和大神
            </div>
          </div>
          <button
            onClick={onClose}
            style={{ padding: "6px 12px", borderRadius: 10, border: "1px solid rgba(148,163,184,0.3)", background: "rgba(30,41,59,0.85)", color: "#e2e8f0", cursor: "pointer", fontWeight: 700 }}
          >
            ✕ 关闭
          </button>
        </div>

        {/* 5 Tabs */}
        <div style={{ display: "flex", gap: 7, padding: "10px 18px", borderBottom: "1px solid rgba(148,163,184,0.14)", flexWrap: "wrap" }}>
          {(
            [
              { id: "action3d", label: "📦 搜打撤 · 跑酷 · 漂流 · 温泉" },
              { id: "cards", label: "🃏 斗地主 · 21点 · 德州扑克" },
              { id: "livestream", label: "🎙️ 实时直播带货 & PK" },
              { id: "farm_pets", label: "🌾 岭南庄园种菜 · 🐾 萌宠赛" },
              { id: "sanhe", label: "🏮 深圳龙华「三和大神」" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              style={{
                padding: "7px 12px",
                borderRadius: 10,
                border: tab === t.id ? "1px solid #fb923c" : "1px solid rgba(148,163,184,0.22)",
                background: tab === t.id ? "rgba(249,115,22,0.24)" : "rgba(15,23,42,0.7)",
                color: tab === t.id ? "#ffedd5" : "#cbd5e1",
                fontWeight: 700,
                fontSize: 12,
                cursor: "pointer",
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div style={{ padding: 18, overflowY: "auto", flex: 1 }}>
          {/* TAB 1: 4 Real-Time 3D Modes */}
          {tab === "action3d" && (
            <div style={{ display: "grid", gap: 14 }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))", gap: 12 }}>
                <div style={{ padding: 14, borderRadius: 12, background: "linear-gradient(140deg, rgba(153,27,27,0.32), rgba(30,41,59,0.72))", border: "1px solid rgba(239,68,68,0.4)" }}>
                  <div style={{ fontSize: 15, fontWeight: 800 }}>📦 大湾区码头「搜打撤」（暗区突围）</div>
                  <div style={{ fontSize: 12, color: "#cbd5e1", margin: "5px 0 10px" }}>
                    在 3D 集装箱码头搜刮金条/光刻芯片/翡翠（[F] 搜刮，[J] 击倒雇佣兵），90 秒内赶到绿色直升机撤离点变现！
                  </div>
                  <button
                    onClick={() => { onStartRaid(); onClose(); }}
                    style={{ width: "100%", padding: "9px 12px", borderRadius: 9, border: "none", background: "#dc2626", color: "#fff", fontWeight: 800, cursor: "pointer" }}
                  >
                    🔫 进入暗区搜打撤（高收益）
                  </button>
                </div>

                <div style={{ padding: 14, borderRadius: 12, background: "linear-gradient(140deg, rgba(109,40,217,0.32), rgba(30,41,59,0.72))", border: "1px solid rgba(167,139,250,0.4)" }}>
                  <div style={{ fontSize: 15, fontWeight: 800 }}>🏃 3D 高空霓虹跑酷塔（Only Up）</div>
                  <div style={{ fontSize: 12, color: "#cbd5e1", margin: "5px 0 10px" }}>
                    12 座高空悬浮霓虹移动跳台直插云霄！按 [空格] 弹跳冲刺登顶赢 ¥1,600 冠军奖金！
                  </div>
                  <button
                    onClick={() => { onStartParkour(); onClose(); }}
                    style={{ width: "100%", padding: "9px 12px", borderRadius: 9, border: "none", background: "#7c3aed", color: "#fff", fontWeight: 800, cursor: "pointer" }}
                  >
                    ⚡ 开启 3D 高空跑酷
                  </button>
                </div>

                <div style={{ padding: 14, borderRadius: 12, background: "linear-gradient(140deg, rgba(8,145,178,0.35), rgba(30,41,59,0.72))", border: "1px solid rgba(34,211,238,0.45)" }}>
                  <div style={{ fontSize: 15, fontWeight: 800 }}>🛶 清远古龙峡 3D 激流漂流</div>
                  <div style={{ fontSize: 12, color: "#cbd5e1", margin: "5px 0 10px" }}>
                    320m 峡谷激流险滩！驾驶 3D 充气漂流艇 [A/D] 躲避巨石、[空格] 破浪飞跃，完赛奖 ¥880+！
                  </div>
                  <button
                    onClick={() => { onStartRafting(); onClose(); }}
                    style={{ width: "100%", padding: "9px 12px", borderRadius: 9, border: "none", background: "#0891b2", color: "#fff", fontWeight: 800, cursor: "pointer" }}
                  >
                    💦 立即开漂（清远古龙峡）
                  </button>
                </div>
              </div>

              {/* ♨️ Guangdong Hot Springs */}
              <div style={{ padding: 14, borderRadius: 12, background: "rgba(30,41,59,0.68)", border: "1px solid rgba(45,212,191,0.35)" }}>
                <div style={{ fontSize: 14, fontWeight: 800, color: "#5eead4", marginBottom: 8 }}>♨️ 广东 3D 温泉泡澡私汤（蒸汽氤氲 · 极速回血回精力回心情）</div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 10 }}>
                  {GBA_HOT_SPRINGS.map((p) => (
                    <div key={p.id} style={{ padding: 11, borderRadius: 10, background: "rgba(15,23,42,0.75)", border: "1px solid rgba(45,212,191,0.22)" }}>
                      <div style={{ fontWeight: 800, fontSize: 13 }}>♨️ {p.name}</div>
                      <div style={{ fontSize: 11, color: "#94a3b8", margin: "3px 0 8px" }}>{p.city} · {p.desc}</div>
                      <button
                        onClick={() => { onEnterHotSpring(p.id); onClose(); }}
                        style={{ width: "100%", padding: "6px 10px", borderRadius: 8, border: "none", background: "#0d9488", color: "#fff", fontWeight: 700, fontSize: 12, cursor: "pointer" }}
                      >
                        步入 3D 温泉池泡澡
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: Cards (DouDiZhu / Blackjack / Texas Hold'em) */}
          {tab === "cards" && (
            <div style={{ display: "grid", gap: 12 }}>
              <Suspense fallback={null}>
                <TableGameStage key={cardGame} mode="cards" frame={cardTableFrame} />
              </Suspense>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {(
                  [
                    { id: "doudizhu", label: "🃏 欢乐斗地主" },
                    { id: "blackjack", label: "♠️ 澳门 21 点" },
                    { id: "holdem", label: "♦️ 澳门德州扑克" },
                  ] as const
                ).map((g) => (
                  <button
                    key={g.id}
                    onClick={() => setCardGame(g.id)}
                    style={{
                      padding: "7px 14px",
                      borderRadius: 9,
                      border: cardGame === g.id ? "1px solid #facc15" : "1px solid rgba(148,163,184,0.25)",
                      background: cardGame === g.id ? "rgba(250,204,21,0.2)" : "rgba(15,23,42,0.75)",
                      color: "#fff",
                      fontWeight: 800,
                      cursor: "pointer",
                    }}
                  >
                    {g.label}
                  </button>
                ))}
              </div>

              {cardGame === "doudizhu" && (() => {
                const me = ddz.seats[0];
                const rightSeat = ddz.seats[1];
                const leftSeat = ddz.seats[2];
                const previewCombo = classifyDouDizhuCombo(
                  ddzSelected.filter((i) => i < me.hand.length).map((i) => me.hand[i]!),
                );
                return (
                <div style={{ padding: 14, borderRadius: 12, background: "rgba(6,78,59,0.52)", border: "1px solid rgba(52,211,153,0.38)", display: "grid", gap: 10 }}>
                  {/* Top Row: 上家 + 底牌/倍率 + 下家 */}
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1.2fr 1fr", gap: 8, alignItems: "center" }}>
                    <div style={{ padding: "8px 10px", borderRadius: 8, background: "rgba(15,23,42,0.65)", border: "1px solid rgba(148,163,184,0.22)" }}>
                      <div style={{ fontSize: 12, fontWeight: 800 }}>
                        {leftSeat.role === "landlord" ? "👑 地主" : "🌾 农民"} · {leftSeat.name}
                      </div>
                      <div style={{ fontSize: 11, color: "#93c5fd" }}>剩余手牌：{leftSeat.hand.length} 张</div>
                      <div style={{ fontSize: 11, color: "#fde68a", marginTop: 3 }}>
                        {leftSeat.passed ? "要不起" : leftSeat.lastPlay ? `打出：${leftSeat.lastPlay.label}` : "等待出牌"}
                      </div>
                    </div>

                    <div style={{ padding: "8px 10px", borderRadius: 8, background: "rgba(15,23,42,0.65)", border: "1px solid rgba(250,204,21,0.3)", textAlign: "center" }}>
                      <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>
                        3张底牌 · 当前倍率 <b style={{ color: "#facc15" }}>×{ddz.multiplier}</b>
                      </div>
                      <div style={{ display: "flex", gap: 4, justifyContent: "center" }}>
                        {ddz.phase === "bidding"
                          ? [0, 1, 2].map((k) => (
                              <span key={k} style={{ padding: "3px 7px", borderRadius: 5, background: "#1e293b", border: "1px solid #475569", fontSize: 11 }}>🂠</span>
                            ))
                          : ddz.dipai.map((c, k) => (
                              <span key={k} style={{ padding: "3px 6px", borderRadius: 5, background: "#f8fafc", color: c.red ? "#dc2626" : "#0f172a", fontWeight: 800, fontSize: 11 }}>
                                {c.suit}{c.rank}
                              </span>
                            ))}
                      </div>
                    </div>

                    <div style={{ padding: "8px 10px", borderRadius: 8, background: "rgba(15,23,42,0.65)", border: "1px solid rgba(148,163,184,0.22)", textAlign: "right" }}>
                      <div style={{ fontSize: 12, fontWeight: 800 }}>
                        {rightSeat.role === "landlord" ? "👑 地主" : "🌾 农民"} · {rightSeat.name}
                      </div>
                      <div style={{ fontSize: 11, color: "#93c5fd" }}>剩余手牌：{rightSeat.hand.length} 张</div>
                      <div style={{ fontSize: 11, color: "#fde68a", marginTop: 3 }}>
                        {rightSeat.passed ? "要不起" : rightSeat.lastPlay ? `打出：${rightSeat.lastPlay.label}` : "等待出牌"}
                      </div>
                    </div>
                  </div>

                  {/* Center Table Combo */}
                  <div style={{ padding: "8px 12px", borderRadius: 8, background: "rgba(15,23,42,0.55)", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                    <div style={{ fontSize: 12, color: "#fde68a" }}>{ddz.log}</div>
                    <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                      <span style={{ fontSize: 11, color: "#94a3b8" }}>桌面牌：</span>
                      {ddz.tableCombo ? (
                        ddz.tableCombo.cards.map((c, ci) => (
                          <span key={ci} style={{ padding: "2px 6px", borderRadius: 5, background: "#f8fafc", color: c.red ? "#dc2626" : "#0f172a", fontWeight: 800, fontSize: 12 }}>
                            {c.suit}{c.rank}
                          </span>
                        ))
                      ) : (
                        <span style={{ fontSize: 12, color: "#6ee7b7", fontWeight: 700 }}>自由先手</span>
                      )}
                    </div>
                  </div>

                  {/* Player Hand (Multi-select) */}
                  <div style={{ fontSize: 12, color: "#e2e8f0" }}>
                    {ddz.phase === "bidding" ? "你的手牌（17张）" : `${me.role === "landlord" ? "👑 地主" : "🌾 农民"} · 你的手牌（${me.hand.length}张 · 点击多选牌型）`}
                    {previewCombo && (
                      <span style={{ marginLeft: 8, padding: "2px 8px", borderRadius: 6, background: "rgba(250,204,21,0.22)", color: "#fde047", fontWeight: 700 }}>
                        已选牌型：{previewCombo.label}
                      </span>
                    )}
                  </div>
                  <div style={{ display: "flex", gap: 5, flexWrap: "wrap", paddingTop: 8 }}>
                    {me.hand.map((c, idx) => {
                      const isSel = ddzSelected.includes(idx);
                      return (
                        <button
                          key={`${c.suit}${c.rank}_${idx}`}
                          type="button"
                          onClick={() => {
                            if (ddz.phase !== "playing") return;
                            setDdzSelected((prev) => (prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]));
                          }}
                          style={{
                            padding: "8px 9px",
                            minWidth: 42,
                            borderRadius: 8,
                            border: isSel ? "2px solid #facc15" : "1px solid #cbd5e1",
                            background: isSel ? "#fef9c3" : "#f8fafc",
                            color: c.red ? "#dc2626" : "#0f172a",
                            fontWeight: 900,
                            fontSize: 13,
                            cursor: ddz.phase === "playing" ? "pointer" : "default",
                            transform: isSel ? "translateY(-8px)" : "none",
                            boxShadow: "0 2px 6px rgba(0,0,0,0.3)",
                          }}
                        >
                          {c.suit}{c.rank}
                        </button>
                      );
                    })}
                  </div>

                  {/* Action Buttons */}
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {ddz.phase === "bidding" && (
                      <>
                        <button
                          onClick={() => { setDdz(bidDouDizhuLandlord(ddz, true)); setDdzSelected([]); }}
                          style={{ padding: "7px 14px", borderRadius: 8, border: "none", background: "#f59e0b", color: "#0f172a", fontWeight: 800, cursor: "pointer", fontSize: 12 }}
                        >
                          👑 叫地主（拿3张底牌）
                        </button>
                        <button
                          onClick={() => { setDdz(bidDouDizhuLandlord(ddz, false)); setDdzSelected([]); }}
                          style={{ padding: "7px 14px", borderRadius: 8, border: "1px solid #94a3b8", background: "transparent", color: "#fff", cursor: "pointer", fontSize: 12 }}
                        >
                          🌾 不叫（当农民）
                        </button>
                      </>
                    )}
                    {ddz.phase === "playing" && (
                      <>
                        <button
                          onClick={() => {
                            const next = playDouDizhuCards(ddz, ddzSelected);
                            const isBig = next.tableCombo?.type === "bomb" || next.tableCombo?.type === "rocket";
                            if (next.seats[0].hand.length !== ddz.seats[0].hand.length) {
                              if (isBig) playBombBlast();
                              else playCardSnap(0);
                              playCardSnap(0.18);
                              setDdzSelected([]);
                            }
                            setDdz(next);
                            if (next.phase === "finished" && next.playerWon && next.payout > 0) {
                              playWinFanfare();
                              onAdjustStats({ money: next.payout, mood: 18, toast: `🃏 三人斗地主获胜！+¥${next.payout}！` });
                            }
                          }}
                          style={{ padding: "7px 16px", borderRadius: 8, border: "none", background: "#10b981", color: "#052e16", fontWeight: 800, cursor: "pointer", fontSize: 12 }}
                        >
                          ▶ 出牌
                        </button>
                        <button
                          onClick={() => {
                            const next = passDouDizhuTurn(ddz);
                            setDdz(next);
                            setDdzSelected([]);
                            if (next.phase === "finished" && next.playerWon && next.payout > 0) {
                              onAdjustStats({ money: next.payout, mood: 18, toast: `🃏 农民合作获胜！+¥${next.payout}！` });
                            }
                          }}
                          style={{ padding: "7px 12px", borderRadius: 8, border: "1px solid #94a3b8", background: "transparent", color: "#fff", cursor: "pointer", fontSize: 12 }}
                        >
                          要不起 / 过牌
                        </button>
                        <button
                          onClick={() => {
                            const hint = suggestDouDizhuHint(ddz);
                            if (hint.length > 0) setDdzSelected(hint);
                            else setDdz((s) => ({ ...s, log: "💡 当前手牌没有能压过桌面的牌型，请点击「要不起 / 过牌」！" }));
                          }}
                          style={{ padding: "7px 12px", borderRadius: 8, border: "1px solid #facc15", background: "rgba(250,204,21,0.16)", color: "#fde047", fontWeight: 700, cursor: "pointer", fontSize: 12 }}
                        >
                          💡 提示出牌
                        </button>
                        <button
                          onClick={() => setDdzSelected([])}
                          style={{ padding: "7px 12px", borderRadius: 8, border: "1px solid #64748b", background: "transparent", color: "#cbd5e1", cursor: "pointer", fontSize: 12 }}
                        >
                          清空选牌
                        </button>
                      </>
                    )}
                    <button
                      onClick={() => { setDdz(createDouDizhuGame()); setDdzSelected([]); }}
                      style={{ padding: "7px 12px", borderRadius: 8, border: "none", background: "#334155", color: "#fff", fontWeight: 700, cursor: "pointer", fontSize: 12 }}
                    >
                      🔄 重新发牌
                    </button>
                  </div>
                </div>
                );
              })()}

              {cardGame === "blackjack" && (() => {
                const finishBlackjack = (playerHand: PlayingCard[], deckNow: PlayingCard[], betNow: number) => {
                  const d = [...deckNow];
                  const dl = [...bjDealer];
                  while (scoreBlackjackHand(dl) < 17 && d.length) dl.push(d.pop()!);
                  setBjDeck(d);
                  setBjDealer(dl);
                  setBjActive(false);
                  const ps = scoreBlackjackHand(playerHand);
                  const ds = scoreBlackjackHand(dl);
                  if (ps > 21) {
                    setBjLog(`💥 爆牌（${ps} 点）！荷官亮暗牌 ${ds} 点胜出。`);
                  } else if (ds > 21 || ps > ds) {
                    const winAmt = betNow * 2;
                    setBjLog(`🏆 你赢了（你 ${ps} vs 庄家 ${ds}）！派彩 +¥${winAmt}！`);
                    onAdjustStats({ money: winAmt, mood: 14, toast: `♠️ 澳门 21 点获胜！+¥${winAmt}！` });
                  } else if (ps === ds) {
                    setBjLog(`🤝 平局（${ps} 点），退回本金 ¥${betNow}！`);
                    onAdjustStats({ money: betNow });
                  } else {
                    setBjLog(`庄家亮暗牌 ${ds} 点胜出（你 ${ps} 点）。`);
                  }
                };
                return (
                <div style={{ padding: 14, borderRadius: 12, background: "rgba(30,41,59,0.75)", border: "1px solid rgba(250,204,21,0.35)", display: "grid", gap: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                    <span>庄家手牌（{bjActive ? `${bjDealer[0]?.bjValue ?? 0}+?` : bjDealer.length ? scoreBlackjackHand(bjDealer) : 0} 点）</span>
                    <span style={{ color: "#fde047", fontWeight: 800 }}>当前下注：¥{bjBet}</span>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    {bjDealer.map((c, i) =>
                      bjActive && i === 1 ? (
                        <span key="hole" style={{ padding: "8px 12px", borderRadius: 8, background: "#1e3a8a", border: "1px solid #93c5fd", fontWeight: 900, fontSize: 14 }}>🂠</span>
                      ) : (
                        renderCardBadge(c, `d_${i}`)
                      ),
                    )}
                  </div>
                  <div style={{ fontSize: 13 }}>你的手牌（<b>{bjPlayer.length ? scoreBlackjackHand(bjPlayer) : 0}</b> 点）：<div style={{ display: "flex", gap: 6, marginTop: 4 }}>{bjPlayer.map((c, i) => renderCardBadge(c, `p_${i}`))}</div></div>
                  <div style={{ fontSize: 12, color: "#fde047" }}>{bjLog}</div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button
                      onClick={() => {
                        if (money < 150) { setBjLog("余额不足 ¥150！"); return; }
                        onAdjustStats({ money: -150 });
                        setBjBet(150);
                        const d = createShuffledDeck(false);
                        const pl = [d.pop()!, d.pop()!];
                        const dl = [d.pop()!, d.pop()!]; // Real casino deal: 1 face-up + 1 face-down hole card!
                        setBjDeck(d);
                        setBjPlayer(pl);
                        setBjDealer(dl);
                        setBjActive(true);
                        const s = scoreBlackjackHand(pl);
                        if (s === 21) {
                          setBjActive(false);
                          setBjLog("🎉 天牌 Blackjack 21 点！2.5 倍派彩 +¥375！");
                          onAdjustStats({ money: 375, mood: 16, toast: "♠️ 澳门 21 点天牌！+¥375！" });
                        } else {
                          setBjLog(`当前 ${s} 点（庄家明牌 ${dl[0]!.suit}${dl[0]!.rank} + 1张暗牌），选择要牌 / 双倍下注 / 停牌！`);
                        }
                      }}
                      style={{ padding: "7px 14px", borderRadius: 8, border: "none", background: "#f59e0b", color: "#0f172a", fontWeight: 800, cursor: "pointer" }}
                    >
                      下注 ¥150 发牌
                    </button>
                    <button
                      disabled={!bjActive}
                      onClick={() => {
                        const d = [...bjDeck];
                        const nextPl = [...bjPlayer, d.pop()!];
                        setBjDeck(d);
                        setBjPlayer(nextPl);
                        const s = scoreBlackjackHand(nextPl);
                        if (s > 21) {
                          setBjActive(false);
                          setBjLog(`💥 爆牌（${s} 点）！荷官亮暗牌 ${scoreBlackjackHand(bjDealer)} 点胜。`);
                        } else {
                          setBjLog(`当前 ${s} 点，可继续要牌或停牌！`);
                        }
                      }}
                      style={{ padding: "7px 14px", borderRadius: 8, border: "none", background: "#0284c7", color: "#fff", fontWeight: 800, cursor: bjActive ? "pointer" : "not-allowed", opacity: bjActive ? 1 : 0.5 }}
                    >
                      要牌 (Hit)
                    </button>
                    <button
                      disabled={!bjActive || bjPlayer.length !== 2 || money < bjBet}
                      onClick={() => {
                        onAdjustStats({ money: -bjBet });
                        const doubledBet = bjBet * 2;
                        setBjBet(doubledBet);
                        const d = [...bjDeck];
                        const nextPl = [...bjPlayer, d.pop()!];
                        setBjPlayer(nextPl);
                        finishBlackjack(nextPl, d, doubledBet);
                      }}
                      style={{ padding: "7px 14px", borderRadius: 8, border: "none", background: "#a855f7", color: "#fff", fontWeight: 800, cursor: bjActive && bjPlayer.length === 2 ? "pointer" : "not-allowed", opacity: bjActive && bjPlayer.length === 2 ? 1 : 0.5 }}
                    >
                      ⚡ 双倍下注 (Double)
                    </button>
                    <button
                      disabled={!bjActive}
                      onClick={() => finishBlackjack(bjPlayer, bjDeck, bjBet)}
                      style={{ padding: "7px 14px", borderRadius: 8, border: "none", background: "#10b981", color: "#fff", fontWeight: 800, cursor: bjActive ? "pointer" : "not-allowed", opacity: bjActive ? 1 : 0.5 }}
                    >
                      停牌 (Stand)
                    </button>
                  </div>
                </div>
                );
              })()}

              {cardGame === "holdem" && (() => {
                const isLive = holdem !== null && holdem.stage !== "idle" && holdem.stage !== "showdown";
                const handleHoldemAction = (act: "check" | "raise" | "allin" | "fold", amt = 100) => {
                  if (!holdem) return;
                  if (act === "raise" && money < amt) return;
                  if (act === "raise") { playChipClink(); onAdjustStats({ money: -amt }); }
                  else if (act === "allin") { playChipClink(); onAdjustStats({ money: -Math.min(300, Math.max(0, Math.floor(money))) }); }
                  else playCardSnap(0);
                  const next = actHoldemPlayer(holdem, act, amt);
                  setHoldem(next);
                  if (next.stage === "showdown" && next.playerWon && next.payout > 0) {
                    playWinFanfare();
                    onAdjustStats({ money: next.payout, mood: 18, toast: `♦️ 四人澳门德州扑克赢 +¥${next.payout}！` });
                  }
                };
                return (
                <div style={{ padding: 14, borderRadius: 14, background: "radial-gradient(circle at 50% 45%, #065f46, #022c22)", border: "2px solid #047857", display: "grid", gap: 10 }}>
                  {/* 4-Player Macau Casino Poker Table */}
                  {holdem ? (
                    <>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                        {[holdem.seats[3], holdem.seats[2], holdem.seats[1]].map((s) => {
                          const isWin = holdem.winnerIds.includes(s.id);
                          return (
                            <div key={s.id} style={{ padding: "8px 10px", borderRadius: 10, background: "rgba(15,23,42,0.72)", border: isWin ? "2px solid #facc15" : "1px solid rgba(148,163,184,0.25)", opacity: s.folded ? 0.52 : 1 }}>
                              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 800 }}>
                                <span>{s.name}</span>
                                <span style={{ color: "#fde047", fontSize: 11 }}>{s.positionLabel}</span>
                              </div>
                              <div style={{ fontSize: 11, color: "#93c5fd", margin: "2px 0 5px" }}>筹码 ¥{s.chips} · {s.lastAction}</div>
                              <div style={{ display: "flex", gap: 4 }}>
                                {holdem.stage === "showdown" && !s.folded
                                  ? s.hole.map((c, ci) => (
                                      <span key={ci} style={{ padding: "3px 6px", borderRadius: 5, background: "#f8fafc", color: c.red ? "#dc2626" : "#0f172a", fontWeight: 900, fontSize: 12 }}>
                                        {c.suit}{c.rank}
                                      </span>
                                    ))
                                  : [0, 1].map((k) => (
                                      <span key={k} style={{ padding: "3px 7px", borderRadius: 5, background: "#1e3a8a", border: "1px solid #93c5fd", fontSize: 12 }}>🂠</span>
                                    ))}
                                {s.handName && holdem.stage === "showdown" && (
                                  <span style={{ fontSize: 11, color: "#4ade80", fontWeight: 800, alignSelf: "center", marginLeft: 4 }}>{s.handName}</span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Center Board & Pot */}
                      <div style={{ padding: 10, borderRadius: 10, background: "rgba(4,47,46,0.75)", border: "1px solid rgba(110,231,183,0.35)", textAlign: "center" }}>
                        <div style={{ fontSize: 12, color: "#fde047", fontWeight: 800, marginBottom: 6 }}>
                          💰 底池 ¥{holdem.pot} · {holdem.stage === "preflop" ? "翻前 (Pre-Flop)" : holdem.stage === "flop" ? "翻牌 (Flop)" : holdem.stage === "turn" ? "转牌 (Turn)" : holdem.stage === "river" ? "河牌 (River)" : "四人摊牌 (Showdown)"}
                        </div>
                        <div style={{ display: "flex", gap: 6, justifyContent: "center", minHeight: 40 }}>
                          {holdem.board.map((c, i) => renderCardBadge(c, `hb_${i}`))}
                          {Array.from({ length: Math.max(0, 5 - holdem.board.length) }).map((_, k) => (
                            <span key={`empty-${k}`} style={{ width: 42, height: 38, borderRadius: 8, border: "1px dashed rgba(148,163,184,0.35)", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 11, color: "#64748b" }}>牌</span>
                          ))}
                        </div>
                      </div>

                      {/* Bottom: Player Seat */}
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, padding: "8px 10px", borderRadius: 10, background: "rgba(15,23,42,0.72)", border: holdem.winnerIds.includes(0) ? "2px solid #facc15" : "1px solid rgba(56,189,248,0.35)" }}>
                        <div>
                          <div style={{ fontSize: 12, fontWeight: 800 }}>
                            {holdem.seats[0].name}（{holdem.seats[0].positionLabel}）· 筹码 ¥{holdem.seats[0].chips}
                            {holdem.seats[0].handName && <span style={{ color: "#fde047", marginLeft: 8 }}>【{holdem.seats[0].handName}】</span>}
                          </div>
                          <div style={{ display: "flex", gap: 6, marginTop: 6 }}>{holdem.seats[0].hole.map((c, i) => renderCardBadge(c, `hh_${i}`))}</div>
                        </div>
                        <div style={{ fontSize: 12, color: "#7dd3fc", maxWidth: 420 }}>{holdem.log}</div>
                      </div>
                    </>
                  ) : (
                    <div style={{ fontSize: 13, color: "#cbd5e1", padding: 12, textAlign: "center" }}>
                      ♦️ 澳门标准四人德州扑克桌（单副 52 张牌 · BTN/SB/BB/UTG 四人同桌 · 翻前/翻牌/转牌/河牌四街下注）
                    </div>
                  )}

                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button
                      onClick={() => {
                        if (money < 100) return;
                        onAdjustStats({ money: -100 });
                        setHoldem(createHoldemTable(100));
                      }}
                      style={{ padding: "7px 14px", borderRadius: 8, border: "none", background: "#0284c7", color: "#fff", fontWeight: 800, cursor: "pointer" }}
                    >
                      🃏 盲注 ¥100 新开一手
                    </button>
                    <button
                      disabled={!isLive}
                      onClick={() => handleHoldemAction("check")}
                      style={{ padding: "7px 14px", borderRadius: 8, border: "none", background: "#10b981", color: "#052e16", fontWeight: 800, cursor: isLive ? "pointer" : "not-allowed", opacity: isLive ? 1 : 0.5 }}
                    >
                      {holdem?.stage === "river" ? "摊牌比大小" : "过牌 / 看下一街"}
                    </button>
                    <button
                      disabled={!isLive}
                      onClick={() => handleHoldemAction("raise", 100)}
                      style={{ padding: "7px 14px", borderRadius: 8, border: "none", background: "#f59e0b", color: "#0f172a", fontWeight: 800, cursor: isLive ? "pointer" : "not-allowed", opacity: isLive ? 1 : 0.5 }}
                    >
                      加注 +¥100
                    </button>
                    <button
                      disabled={!isLive}
                      onClick={() => handleHoldemAction("allin")}
                      style={{ padding: "7px 14px", borderRadius: 8, border: "none", background: "#dc2626", color: "#fff", fontWeight: 800, cursor: isLive ? "pointer" : "not-allowed", opacity: isLive ? 1 : 0.5 }}
                    >
                      🔥 All-In 摊牌
                    </button>
                    <button
                      disabled={!isLive}
                      onClick={() => handleHoldemAction("fold")}
                      style={{ padding: "7px 12px", borderRadius: 8, border: "1px solid #94a3b8", background: "transparent", color: "#e2e8f0", cursor: isLive ? "pointer" : "not-allowed", opacity: isLive ? 1 : 0.5 }}
                    >
                      弃牌
                    </button>
                  </div>
                </div>
                );
              })()}
            </div>
          )}

          {/* TAB 3: Real 30-Second Livestream Commerce & Rival PK */}
          {tab === "livestream" && (() => {
            const totalPk = Math.max(1, pkMyScore + pkRivalScore);
            const myPct = Math.round((pkMyScore / totalPk) * 100);
            const activeQa = pkQaIdx !== null ? STREAM_QA_EVENTS[pkQaIdx]! : null;
            return (
            <div style={{ display: "grid", gap: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, padding: 12, borderRadius: 12, background: "linear-gradient(90deg, rgba(225,29,72,0.25), rgba(147,51,234,0.25))", border: "1px solid rgba(244,114,182,0.4)" }}>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 800 }}>
                    🔴 LIVE 湾区顶流带货直播间 · 在线 {viewers.toLocaleString()} 人 {pkSecLeft > 0 ? `· ⏱️ PK 倒计时 ${pkSecLeft}s` : ""}
                  </div>
                  <div style={{ fontSize: 12, color: "#fbcfe8" }}>
                    累计 GMV：¥{gmv.toLocaleString()} · 实时对抗：我方 <b>{pkMyScore}</b> vs 对手 <b>{pkRivalScore}</b>
                    {pkSurgeSec > 0 && <span style={{ marginLeft: 8, color: "#fde047", fontWeight: 800 }}>🔥 2× 流量爆发中 ({pkSurgeSec}s)</span>}
                  </div>
                </div>
                <div style={{ width: 220, height: 12, borderRadius: 99, background: "#334155", overflow: "hidden" }}>
                  <div style={{ width: `${myPct}%`, height: "100%", background: "linear-gradient(90deg, #ec4899, #f59e0b)", transition: "width 0.25s" }} />
                </div>
              </div>

              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {GBA_STREAM_PRODUCTS.map((p, i) => (
                  <button
                    key={p.id}
                    onClick={() => setStreamProdIdx(i)}
                    style={{
                      padding: "6px 10px",
                      borderRadius: 8,
                      border: streamProdIdx === i ? "1px solid #f472b6" : "1px solid rgba(148,163,184,0.22)",
                      background: streamProdIdx === i ? "rgba(236,72,153,0.22)" : "rgba(15,23,42,0.7)",
                      color: "#fff",
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    {p.icon} {p.name} (¥{p.unitPrice})
                  </button>
                ))}
              </div>

              {activeQa && pkSecLeft > 0 && (
                <div style={{ padding: 10, borderRadius: 10, background: "rgba(131,24,67,0.7)", border: "1px solid #f472b6", display: "grid", gap: 6 }}>
                  <div style={{ fontSize: 13, fontWeight: 800, color: "#fde047" }}>⚡ 突发弹幕互动：{activeQa.question}</div>
                  {activeQa.options.map((opt, oi) => (
                    <button
                      key={oi}
                      onClick={() => {
                        setPkMyScore((s) => Math.max(0, s + opt.boost));
                        if (opt.boost >= 15) setPkSurgeSec(6);
                        setDanmaku((prev) => [opt.reply, ...prev].slice(0, 5));
                        setPkQaIdx(null);
                      }}
                      style={{ padding: "6px 10px", borderRadius: 7, border: "1px solid #f472b6", background: "rgba(15,23,42,0.85)", color: "#fff", textAlign: "left", fontSize: 12, cursor: "pointer" }}
                    >
                      {opt.text}
                    </button>
                  ))}
                </div>
              )}

              <div style={{ padding: 10, borderRadius: 10, background: "rgba(15,23,42,0.78)", minHeight: 84, display: "grid", gap: 4 }}>
                {danmaku.map((d, i) => (
                  <div key={i} style={{ fontSize: 12, color: i === 0 ? "#fde047" : "#cbd5e1" }}>{d}</div>
                ))}
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
                <button
                  onClick={() => {
                    setPkMyScore(50);
                    setPkRivalScore(50);
                    setPkSecLeft(30);
                    setPkSurgeSec(0);
                    setPkQaIdx(0);
                    setDanmaku((prev) => ["⚔️ 30 秒实时连麦 PK 正式开始！对手正在猛冲业绩，抓紧答弹幕+上链接！", ...prev].slice(0, 5));
                  }}
                  style={{ padding: "10px 8px", borderRadius: 9, border: "none", background: "#f59e0b", color: "#0f172a", fontWeight: 800, cursor: "pointer" }}
                >
                  {pkSecLeft > 0 ? `⏱️ PK 进行中 (${pkSecLeft}s)` : "⚔️ 开启 30s 实时连麦 PK"}
                </button>
                <button
                  disabled={pkSecLeft <= 0}
                  onClick={() => {
                    const mult = pkSurgeSec > 0 ? 2 : 1;
                    const sold = (2 + Math.floor(Math.random() * 4)) * mult;
                    const sales = sold * activeProd.unitPrice;
                    const comm = Math.round((sales * activeProd.commissionPct) / 100);
                    setGmv((g) => g + sales);
                    setViewers((v) => v + 45 * mult);
                    setPkMyScore((s) => s + 8 * mult);
                    setDanmaku((prev) => [`🔥 ${mult === 2 ? "【2×爆发】" : ""}秒空 ${sold} 单【${activeProd.name}】！佣金 +¥${comm}！`, ...prev].slice(0, 5));
                    onAdjustStats({ money: comm, energy: -2, mood: 4 });
                  }}
                  style={{ padding: "10px 8px", borderRadius: 9, border: "none", background: "#ec4899", color: "#fff", fontWeight: 800, cursor: pkSecLeft > 0 ? "pointer" : "not-allowed", opacity: pkSecLeft > 0 ? 1 : 0.5 }}
                >
                  🔥 321 上链接卖货 {pkSurgeSec > 0 ? "(2×)" : ""}
                </button>
                <button
                  disabled={pkSecLeft <= 0}
                  onClick={() => {
                    setViewers((v) => v + 90);
                    setPkMyScore((s) => s + 6);
                    setDanmaku((prev) => ["❤️ 观众疯狂点赞刷屏！直播间热度上涨！", ...prev].slice(0, 5));
                  }}
                  style={{ padding: "10px 8px", borderRadius: 9, border: "none", background: "#8b5cf6", color: "#fff", fontWeight: 800, cursor: pkSecLeft > 0 ? "pointer" : "not-allowed", opacity: pkSecLeft > 0 ? 1 : 0.5 }}
                >
                  💬 喊麦宠粉涨人气
                </button>
              </div>
            </div>
            );
          })()}

          {/* TAB 4: Lingnan Farm & Collectible Pets */}
          {tab === "farm_pets" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))", gap: 14 }}>
              {/* 🌾 Farm */}
              <div style={{ padding: 14, borderRadius: 12, background: "rgba(20,83,45,0.38)", border: "1px solid rgba(74,222,128,0.35)" }}>
                <div style={{ fontSize: 14, fontWeight: 800, color: "#86efac", marginBottom: 8 }}>🌾 岭南田园庄园（累计丰收 {farm.harvestedTotal} 次）</div>
                <div style={{ display: "flex", gap: 6, marginBottom: 10, flexWrap: "wrap" }}>
                  {LINGNAN_CROPS.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => setSelectedCropId(c.id)}
                      style={{
                        padding: "4px 8px",
                        borderRadius: 7,
                        border: selectedCropId === c.id ? "1px solid #4ade80" : "1px solid rgba(148,163,184,0.22)",
                        background: selectedCropId === c.id ? "rgba(34,197,94,0.24)" : "rgba(15,23,42,0.7)",
                        color: "#fff",
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      {c.icon} {c.name} (¥{c.seedCost}→¥{c.sellPrice})
                    </button>
                  ))}
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 7 }}>
                  {farm.plots.map((plot, idx) => {
                    const spec = plot.cropId ? LINGNAN_CROPS.find((c) => c.id === plot.cropId) : null;
                    const ready = spec ? plot.progress >= spec.growSteps : false;
                    return (
                      <button
                        key={idx}
                        onClick={() => {
                          const plots = farm.plots.map((p) => ({ ...p }));
                          const cur = plots[idx]!;
                          if (!cur.cropId) {
                            const crop = LINGNAN_CROPS.find((c) => c.id === selectedCropId) ?? LINGNAN_CROPS[0]!;
                            if (money < crop.seedCost) { onAdjustStats({ toast: `买种子需要 ¥${crop.seedCost}！` }); return; }
                            onAdjustStats({ money: -crop.seedCost, toast: `🌱 已种下【${crop.name}】，点击浇水加速成熟！` });
                            cur.cropId = crop.id;
                            cur.progress = 0;
                            updateFarm({ ...farm, plots });
                          } else if (spec && cur.progress < spec.growSteps) {
                            cur.progress += 1;
                            updateFarm({ ...farm, plots });
                          } else if (spec) {
                            cur.cropId = null;
                            cur.progress = 0;
                            updateFarm({ plots, harvestedTotal: farm.harvestedTotal + 1 });
                            onAdjustStats({ money: spec.sellPrice, mood: 8, toast: `🌾 采收【${spec.name}】售出 +¥${spec.sellPrice}！` });
                          }
                        }}
                        style={{
                          padding: "10px 6px",
                          borderRadius: 9,
                          border: ready ? "1px solid #facc15" : "1px solid rgba(74,222,128,0.28)",
                          background: ready ? "rgba(250,204,21,0.2)" : "rgba(15,23,42,0.72)",
                          color: "#fff",
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {!spec ? "🟫 点击播种" : ready ? `${spec.icon} 成熟！采收` : `${spec.icon} 浇水 ${plot.progress}/${spec.growSteps}`}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 🐾 Collectible Pets */}
              <div style={{ padding: 14, borderRadius: 12, background: "rgba(30,41,59,0.68)", border: "1px solid rgba(56,189,248,0.35)", display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ fontSize: 14, fontWeight: 800, color: "#7dd3fc" }}>🐾 湾区萌宠收服 & 街头敏捷赛</div>
                <div style={{ fontSize: 12, color: "#fde68a" }}>{petLog}</div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 6 }}>
                  {GBA_COLLECTIBLE_PETS.map((p) => {
                    const owned = pets.owned[p.id];
                    return (
                      <div key={p.id} style={{ padding: 7, borderRadius: 8, background: owned ? "rgba(14,165,233,0.18)" : "rgba(15,23,42,0.65)", border: "1px solid rgba(148,163,184,0.2)", fontSize: 11 }}>
                        <div style={{ fontWeight: 800 }}>{p.icon} [{p.rarity}] {p.name}</div>
                        <div style={{ color: "#94a3b8" }}>{owned ? `Lv.${owned.level} · 胜 ${owned.wins} 场` : `出没：${p.habitat}`}</div>
                      </div>
                    );
                  })}
                </div>
                {petMini && (
                  <div style={{ padding: 10, borderRadius: 10, background: "rgba(15,23,42,0.88)", border: "2px solid #38bdf8", display: "grid", gap: 8 }}>
                    <div style={{ fontSize: 12, fontWeight: 800, color: "#fde047" }}>
                      {petMini.mode === "capture"
                        ? `🎯 发现野生 ${petMini.targetPet.icon} [${petMini.targetPet.rarity}] ${petMini.targetPet.name}！光标进绿区时抛出收服！`
                        : `🏆 ${petMini.targetPet.icon} 跨栏敏捷赛（第 ${petMini.round}/${petMini.maxRounds} 栏 · 得分 ${petMini.score}）`}
                    </div>
                    <div style={{ position: "relative", height: 24, borderRadius: 999, background: "#020617", border: "1px solid #475569", overflow: "hidden" }}>
                      <div style={{ position: "absolute", left: "38%", width: "24%", top: 0, bottom: 0, background: "rgba(34,197,94,0.5)", borderLeft: "2px solid #4ade80", borderRight: "2px solid #4ade80" }} />
                      <div style={{ position: "absolute", left: `calc(${petBarPos.toFixed(1)}% - 6px)`, top: 2, width: 12, height: 18, borderRadius: 5, background: "#facc15" }} />
                    </div>
                    <div style={{ display: "flex", gap: 8 }}>
                      <button
                        onClick={() => {
                          const hit = evaluateTimingBar(petBarPos, 38, 62);
                        playClubBeat(hit.grade);
                          if (petMini.mode === "capture") {
                            if (hit.grade !== "miss") {
                              const pick = petMini.targetPet;
                              const existing = pets.owned[pick.id];
                              const nextOwned = {
                                ...pets.owned,
                                [pick.id]: existing ? { ...existing, level: existing.level + 1 } : { level: 1, wins: 0 },
                              };
                              updatePets({ owned: nextOwned, activePetId: pick.id });
                              const msg = existing
                                ? `${hit.label} 成功训练【${pick.name}】升至 Lv.${existing.level + 1}！`
                                : `${hit.label} 成功收服 [${pick.rarity}] 湾区萌宠【${pick.name}】！`;
                              setPetLog(msg);
                              onAdjustStats({ mood: 14, toast: msg });
                            } else {
                              setPetLog(`😅 扔偏了！${petMini.targetPet.name} 灵巧躲开跑掉了，再试一次！`);
                            }
                            setPetMini(null);
                          } else {
                            const nextScore = petMini.score + hit.points;
                            if (petMini.round >= petMini.maxRounds) {
                              const win = nextScore >= 230;
                              const prize = win ? 480 : 120;
                              const pid = petMini.targetPet.id;
                              const info = pets.owned[pid] ?? { level: 1, wins: 0 };
                              if (win) updatePets({ ...pets, owned: { ...pets.owned, [pid]: { ...info, wins: info.wins + 1 } } });
                              const msg = win
                                ? `🏆 ${petMini.targetPet.icon} 跨栏敏捷赛夺冠（总分 ${nextScore}）！奖金 +¥${prize}！`
                                : `🐾 跨栏敏捷赛完赛（总分 ${nextScore}），获鼓励奖 +¥${prize}`;
                              setPetLog(msg);
                              onAdjustStats({ money: prize, mood: 14, toast: msg });
                              setPetMini(null);
                            } else {
                              setPetMini({ ...petMini, round: petMini.round + 1, score: nextScore });
                              setPetLog(`${hit.label} 越过第 ${petMini.round} 栏（累计 ${nextScore} 分）！`);
                            }
                          }
                        }}
                        style={{ padding: "6px 14px", borderRadius: 8, border: "none", background: "#f59e0b", color: "#0f172a", fontWeight: 800, cursor: "pointer", fontSize: 12 }}
                      >
                        {petMini.mode === "capture" ? "🎯 立即捕获！" : "⬆️ 跨栏起跳！"}
                      </button>
                      <button onClick={() => setPetMini(null)} style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid #64748b", background: "transparent", color: "#cbd5e1", cursor: "pointer", fontSize: 12 }}>取消</button>
                    </div>
                  </div>
                )}

                <div style={{ display: "flex", gap: 8, marginTop: "auto" }}>
                  <button
                    onClick={() => {
                      const pick = GBA_COLLECTIBLE_PETS[Math.floor(Math.random() * GBA_COLLECTIBLE_PETS.length)]!;
                      setPetMini({ mode: "capture", targetPet: pick, round: 1, maxRounds: 1, score: 0 });
                    }}
                    style={{ flex: 1, padding: "8px 10px", borderRadius: 8, border: "none", background: "#0284c7", color: "#fff", fontWeight: 800, cursor: "pointer", fontSize: 12 }}
                  >
                    🎯 公园时机捕获
                  </button>
                  <button
                    onClick={() => {
                      const pid = pets.activePetId ?? "gba_tugou";
                      const spec = GBA_COLLECTIBLE_PETS.find((p) => p.id === pid) ?? GBA_COLLECTIBLE_PETS[0]!;
                      setPetMini({ mode: "agility", targetPet: spec, round: 1, maxRounds: 4, score: 0 });
                    }}
                    style={{ flex: 1, padding: "8px 10px", borderRadius: 8, border: "none", background: "#10b981", color: "#fff", fontWeight: 800, cursor: "pointer", fontSize: 12 }}
                  >
                    🏆 跨栏敏捷赛 (4栏)
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: 🏮 深圳龙华「三和大神」生存与逆袭模拟器 */}
          {tab === "sanhe" && (
            <div style={{ display: "grid", gap: 14 }}>
              <div style={{ padding: 14, borderRadius: 12, background: "linear-gradient(120deg, rgba(180,83,9,0.32), rgba(30,41,59,0.8))", border: "1px solid rgba(251,191,36,0.45)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                  <div>
                    <div style={{ fontSize: 16, fontWeight: 800, color: "#fde047" }}>🏮 深圳龙华三和人力市场 · 江湖称号：【{sanhe.rank}】</div>
                    <div style={{ fontSize: 12, color: "#fde68a", marginTop: 3 }}>
                      “做一天玩三天，提桶跑路不留遗憾，或攒够 ¥5,000 一路逆袭南山科技园老板！”
                    </div>
                  </div>
                  <div style={{ fontSize: 12, color: "#e2e8f0" }}>
                    日结 {sanhe.dayJobsDone} 次 · 挂逼面 {sanhe.guabiNoodlesEaten} 碗 · 大水 {sanhe.bigWaterDrunk} 瓶 · 通宵 {sanhe.netCafeNights} 晚
                  </div>
                </div>
              </div>

              {sanheShift && (
                <div style={{ padding: 14, borderRadius: 12, background: "rgba(15,23,42,0.92)", border: "2px solid #38bdf8", display: "grid", gap: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div style={{ fontSize: 14, fontWeight: 800, color: "#fde047" }}>
                      {sanheShift.kind === "factory" ? "🔧 龙华电子厂流水线质检工位" : "📦 龙华物流园快递分拣传送带"}（进度 {sanheShift.done}/{sanheShift.total} · 准确 {sanheShift.correct}）
                    </div>
                    <button onClick={() => setSanheShift(null)} style={{ padding: "4px 10px", borderRadius: 7, border: "1px solid #64748b", background: "transparent", color: "#cbd5e1", cursor: "pointer", fontSize: 12 }}>下工</button>
                  </div>
                  <div style={{ fontSize: 12, color: "#93c5fd" }}>{sanheShift.log}</div>
                  {sanheShift.kind === "factory" && sanheShift.part && (
                    <div style={{ display: "grid", gap: 8 }}>
                      <div style={{ padding: 12, borderRadius: 10, background: "rgba(30,41,59,0.9)", border: "1px solid rgba(148,163,184,0.3)", fontSize: 14, fontWeight: 800 }}>
                        当前流水线工件：{sanheShift.part.label}
                        <span style={{ marginLeft: 10, color: sanheShift.part.defective ? "#f87171" : "#4ade80" }}>
                          {sanheShift.part.defective ? `⚠️ 异常：${sanheShift.part.defectReason}` : "✅ 外观焊点正常"}
                        </span>
                      </div>
                      <div style={{ display: "flex", gap: 10 }}>
                        {([false, true] as const).map((markDefect) => (
                          <button
                            key={String(markDefect)}
                            onClick={() => {
                              const ok = sanheShift.part!.defective === markDefect;
                              const nextDone = sanheShift.done + 1;
                              const nextCorrect = sanheShift.correct + (ok ? 1 : 0);
                              if (nextDone >= sanheShift.total) {
                                const pay = 90 + nextCorrect * 30;
                                updateSanhe({ dayJobsDone: sanhe.dayJobsDone + 1, daysSurvived: sanhe.daysSurvived + 1 }, money + pay);
                                onAdjustStats({ money: pay, energy: -24, mood: -4, toast: `🔧 电子厂日结完工（质检准确 ${nextCorrect}/${sanheShift.total}）！现金秒结 +¥${pay}！` });
                                setSanheShift(null);
                              } else {
                                setSanheShift({
                                  ...sanheShift,
                                  done: nextDone,
                                  correct: nextCorrect,
                                  part: generateAssemblyPart(nextDone + 1),
                                  log: ok ? "✅ 质检准确！下一件工件已滑入工位" : "❌ 误判扣绩效！仔细看焊点状态",
                                });
                              }
                            }}
                            style={{ flex: 1, padding: "10px", borderRadius: 9, border: "none", background: markDefect ? "#dc2626" : "#16a34a", color: "#fff", fontWeight: 800, cursor: "pointer" }}
                          >
                            {markDefect ? "❌ 挑出次品" : "✅ 放行良品"}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {sanheShift.kind === "parcel" && sanheShift.parcel && (
                    <div style={{ display: "grid", gap: 8 }}>
                      <div style={{ padding: 12, borderRadius: 10, background: "rgba(30,41,59,0.9)", border: "1px solid rgba(148,163,184,0.3)", fontSize: 14, fontWeight: 800 }}>
                        📦 当前面单目的地：<span style={{ color: "#fde047" }}>{sanheShift.parcel.dest} · {sanheShift.parcel.district}</span>
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
                        {PARCEL_REGIONS.map((reg: ParcelRegion) => (
                          <button
                            key={reg}
                            onClick={() => {
                              const ok = sanheShift.parcel!.dest === reg;
                              const nextDone = sanheShift.done + 1;
                              const nextCorrect = sanheShift.correct + (ok ? 1 : 0);
                              if (nextDone >= sanheShift.total) {
                                const pay = 110 + nextCorrect * 35;
                                updateSanhe({ dayJobsDone: sanhe.dayJobsDone + 1, daysSurvived: sanhe.daysSurvived + 1 }, money + pay);
                                onAdjustStats({ money: pay, energy: -30, mood: -6, toast: `📦 快递分拣日结完工（准确 ${nextCorrect}/${sanheShift.total}）！现场结现 +¥${pay}！` });
                                setSanheShift(null);
                              } else {
                                setSanheShift({
                                  ...sanheShift,
                                  done: nextDone,
                                  correct: nextCorrect,
                                  parcel: generateExpressParcel(nextDone + 1),
                                  log: ok ? `✅ 精准投入【${reg}】分拣口！` : `❌ 分错口了！刚才那件应发往【${sanheShift.parcel!.dest}】`,
                                });
                              }
                            }}
                            style={{ padding: "10px 6px", borderRadius: 9, border: "none", background: "#0284c7", color: "#fff", fontWeight: 800, cursor: "pointer" }}
                          >
                            投入 {reg} 格口
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
                <button
                  onClick={() => {
                    setSanheShift({
                      kind: "factory",
                      done: 0,
                      total: 6,
                      correct: 0,
                      part: generateAssemblyPart(1),
                      log: "流水线开机！判断每个工件是「良品」还是「次品」，共 6 件按准确率现结工资！",
                    });
                  }}
                  style={{ textAlign: "left", padding: 12, borderRadius: 11, border: "1px solid rgba(56,189,248,0.35)", background: "rgba(15,23,42,0.78)", color: "#fff", cursor: "pointer" }}
                >
                  <div style={{ fontWeight: 800, fontSize: 13 }}>🔧 龙华电子厂流水线质检日结</div>
                  <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 4 }}>实时质检 6 件工件 · 最高现金秒结 +¥270</div>
                </button>

                <button
                  onClick={() => {
                    setSanheShift({
                      kind: "parcel",
                      done: 0,
                      total: 6,
                      correct: 0,
                      parcel: generateExpressParcel(1),
                      log: "夜班传送带启动！按面单城市准确投入对应湾区格口，共 6 件计件结算！",
                    });
                  }}
                  style={{ textAlign: "left", padding: 12, borderRadius: 11, border: "1px solid rgba(56,189,248,0.35)", background: "rgba(15,23,42,0.78)", color: "#fff", cursor: "pointer" }}
                >
                  <div style={{ fontWeight: 800, fontSize: 13 }}>📦 快递夜班湾区城市分拣日结</div>
                  <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 4 }}>实时分拣 6 件包裹 · 最高现结 +¥320</div>
                </button>

                <button
                  onClick={() => {
                    if (money < 4) { onAdjustStats({ toast: "口袋连 ¥4 都没有了，先去海信门口蹲个日结吧！" }); return; }
                    updateSanhe({ guabiNoodlesEaten: sanhe.guabiNoodlesEaten + 1 }, money - 4);
                    onAdjustStats({ money: -4, energy: 22, mood: 10, toast: "🍜 双丰面馆 4 元清汤挂逼面下肚！暖胃续命，精力 +22！" });
                  }}
                  style={{ textAlign: "left", padding: 12, borderRadius: 11, border: "1px solid rgba(251,191,36,0.35)", background: "rgba(15,23,42,0.78)", color: "#fff", cursor: "pointer" }}
                >
                  <div style={{ fontWeight: 800, fontSize: 13 }}>🍜 双丰面馆 · 4 元挂逼面</div>
                  <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 4 }}>三和灵魂美食 · 仅花 ¥4 恢复精力 +22、心情 +10</div>
                </button>

                <button
                  onClick={() => {
                    if (money < 2) { onAdjustStats({ toast: "连 ¥2 大水都买不起了，速去干日结！" }); return; }
                    updateSanhe({ bigWaterDrunk: sanhe.bigWaterDrunk + 1 }, money - 2);
                    onAdjustStats({ money: -2, energy: 14, mood: 6, toast: "💧 2 元清蓝 2L 大水吨吨吨！性价比拉满！" });
                  }}
                  style={{ textAlign: "left", padding: 12, borderRadius: 11, border: "1px solid rgba(34,211,238,0.35)", background: "rgba(15,23,42,0.78)", color: "#fff", cursor: "pointer" }}
                >
                  <div style={{ fontWeight: 800, fontSize: 13 }}>💧 2 元清蓝 2L 大水</div>
                  <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 4 }}>一瓶喝两天 · 仅花 ¥2 恢复精力 +14</div>
                </button>

                <button
                  onClick={() => {
                    if (money < 10) { onAdjustStats({ toast: "网吧包夜需要 ¥10！" }); return; }
                    updateSanhe({ netCafeNights: sanhe.netCafeNights + 1, daysSurvived: sanhe.daysSurvived + 1 }, money - 10);
                    onAdjustStats({ money: -10, energy: -12, mood: 32, toast: "🖥️ 三和网吧 10 元通宵包夜开黑！心情暴涨 +32！" });
                  }}
                  style={{ textAlign: "left", padding: 12, borderRadius: 11, border: "1px solid rgba(168,85,247,0.35)", background: "rgba(15,23,42,0.78)", color: "#fff", cursor: "pointer" }}
                >
                  <div style={{ fontWeight: 800, fontSize: 13 }}>🖥️ 三和网吧 10 元通宵包夜</div>
                  <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 4 }}>开黑刷剧吹空调 · 仅花 ¥10 心情 +32</div>
                </button>

                <button
                  onClick={() => {
                    if (money < 15) { onAdjustStats({ toast: "海信挂逼床位需要 ¥15！" }); return; }
                    updateSanhe({ daysSurvived: sanhe.daysSurvived + 1 }, money - 15);
                    onAdjustStats({ money: -15, energy: 85, mood: 15, toast: "🛏️ 海信大酒店 15 元床位一觉到天亮！精力满血复活！" });
                  }}
                  style={{ textAlign: "left", padding: 12, borderRadius: 11, border: "1px solid rgba(16,185,129,0.35)", background: "rgba(15,23,42,0.78)", color: "#fff", cursor: "pointer" }}
                >
                  <div style={{ fontWeight: 800, fontSize: 13 }}>🛏️ 海信大酒店 15 元床位</div>
                  <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 4 }}>歇脚回血圣地 · 仅花 ¥15 精力 +85</div>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
