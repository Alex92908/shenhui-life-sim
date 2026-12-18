import React, { lazy, Suspense, useEffect, useMemo, useState } from "react";

const TableGameStage = lazy(() => import("./TableGameStage").then(({ TableGameStage }) => ({ default: TableGameStage })));
import {
  CAREER_ROUTE_SPECS,
  type ActiveCareerRoute,
  type CareerRouteJobId,
} from "../gameplay/careerRoutesEngine";
import {
  ENTERTAINMENT_VENUES,
  createMahjongGame,
  discardMahjongTile,
  claimMahjongAction,
  declareMahjongAnKong,
  getPlayerAnKongTiles,
  getMahjongWaitingTiles,
  declareMahjongWin,
  mahjongTileLabel,
  mahjongTileColor,
  canWinMahjong,
  getGomokuWinLine,
  isGomokuDraw,
  pickGomokuAiMove,
  playGoMove,
  pickGoAiMove,
  createInitialXiangqi,
  xiangqiGlyph,
  getXiangqiMoves,
  pickXiangqiAiMove,
  createInitialChess,
  chessGlyph,
  getChessMoves,
  pickChessAiMove,
  type MahjongRule,
  type MahjongState,
} from "../gameplay/boardGamesAndVenues";
import { evaluateNpcUtility, generateHybridNpcReply } from "../gameplay/hybridNpcBrain";
import {
  evaluateCityEconomy,
  executeBuyCommodity,
  executeSellCommodity,
  loadTradeCargo,
  type TradeCargoMap,
} from "../gameplay/livingEconomy";
import type { WorldRegionId } from "../cityData";
import type { CommercialLayout } from "../gameplay/commercialInteriors";
import {
  playClubBeat,
  playMahjongCall,
  playTileClack,
  playWinFanfare,
  playWoodStoneTap,
} from "../audio/gameFeelAudio";
import {
  BAR_INGREDIENTS,
  DATE_SCENES,
  evaluateTimingBar,
  getCampusQuizForCourse,
  scoreCocktailMix,
  VENUE_COCKTAIL_RECIPES,
  type CocktailRecipe,
} from "../gameplay/realInteractiveMinigames";
import {
  GBA_CAMPUS_COURSES,
  GBA_COMPANIONS,
  GBA_VENTURES,
  GBA_MILESTONES,
  loadLifeProgression,
  saveLifeProgression,
  computeDegree,
  computeDailyYield,
  claimReadyMilestones,
  type LifeProgressionState,
} from "../gameplay/lifeProgression";

export type HubTab = "racing" | "career" | "venues" | "boardgames" | "ai_npc" | "life_campus";

interface Props {
  open: boolean;
  initialTab?: HubTab;
  onClose: () => void;
  cityLabel: string;
  regionId?: WorldRegionId;
  day?: number;
  hour: number;
  money?: number;
  onEconomyTrade?: (deltaMoney: number, toast: string) => void;
  weather: string;
  wantedStars: number;
  activeRoute: ActiveCareerRoute | null;
  onStartCareerRoute: (jobId: CareerRouteJobId) => void;
  onCompleteCareerStop: () => void;
  onStartHorseRide: () => void;
  onStartHorseRace: () => void;
  onStartAlpineGlideRace: () => void;
  onStartParagliderVehicle: () => void;
  onStartWingsuitRace: () => void;
  onStartWingsuitFree: () => void;
  onStartPlaneSkydive: () => void;
  onStartPlaneWingsuit: () => void;
  onVenueActivity: (cost: number, mood: number, energy: number, toast: string) => void;
  onBoardGameReward: (amount: number, msg: string) => void;
  onEnterRegionalInterior?: (preset: { id: string; name: string; layout: CommercialLayout }) => void;
  onYachtToDive?: () => void;
  onRooftopBaseJump?: () => void;
  onStartIslandSurvival?: () => void;
  onStartForestSurvival?: () => void;
  onStart3dDanceFloor?: (venueName: string) => void;
  nearbyNpc?: { name: string; job: string; rel: number } | null;
}

const cardStyle: React.CSSProperties = {
  background: "rgba(30, 41, 59, 0.85)",
  border: "1px solid rgba(148, 163, 184, 0.22)",
  borderRadius: 12,
  padding: 12,
};

const btnStyle: React.CSSProperties = {
  background: "linear-gradient(135deg, #2563eb, #1d4ed8)",
  color: "#fff",
  border: "none",
  borderRadius: 8,
  padding: "7px 12px",
  fontWeight: 600,
  cursor: "pointer",
  fontSize: 13,
};

export const GbaActivitiesHubModal: React.FC<Props> = ({
  open,
  initialTab = "racing",
  onClose,
  cityLabel,
  regionId = "sz",
  day = 1,
  hour,
  money = 0,
  onEconomyTrade,
  weather,
  wantedStars,
  activeRoute,
  onStartCareerRoute,
  onCompleteCareerStop,
  onStartHorseRide,
  onStartHorseRace,
  onStartAlpineGlideRace,
  onStartParagliderVehicle,
  onStartWingsuitRace,
  onStartWingsuitFree,
  onStartPlaneSkydive,
  onStartPlaneWingsuit,
  onVenueActivity,
  onBoardGameReward,
  onEnterRegionalInterior,
  onYachtToDive,
  onRooftopBaseJump,
  onStartIslandSurvival,
  onStartForestSurvival,
  onStart3dDanceFloor,
  nearbyNpc,
}) => {
  const [tab, setTab] = useState<HubTab>(initialTab);
  const [lifeState, setLifeState] = useState<LifeProgressionState>(() => loadLifeProgression());
  const [lifeMsg, setLifeMsg] = useState("");
  const commitLife = (nextState: LifeProgressionState, deltaMoney: number, baseMsg: string) => {
    const msRes = claimReadyMilestones(nextState);
    saveLifeProgression(msRes.next);
    setLifeState(msRes.next);
    const totalDelta = deltaMoney + msRes.bonusYuan;
    const msText = msRes.unlockedTitles.length > 0 ? ` 🎉 解锁里程碑【${msRes.unlockedTitles[0]}】+¥${msRes.bonusYuan}` : "";
    const fullMsg = `${baseMsg}${msText}`;
    setLifeMsg(fullMsg);
    onEconomyTrade?.(totalDelta, fullMsg);
  };
  const [boardGame, setBoardGame] = useState<"gd_mj" | "fc_mj" | "gomoku" | "go" | "xiangqi" | "chess">("gd_mj");

  // Mahjong state + staggered 4-seat turn pacing & dramatic call banner
  const [mj, setMj] = useState<MahjongState>(() => createMahjongGame("guangdong"));
  const [mjBusySeat, setMjBusySeat] = useState<number | null>(null);
  const [mjBanner, setMjBanner] = useState<string | null>(null);
  const [mjTableMove, setMjTableMove] = useState<{ seat: number; tile: number } | null>(null);
  const mjTableFrame = useMemo(() => {
    const piece = (tile: number) => ({ label: mahjongTileLabel(tile), color: mahjongTileColor(tile) });
    return {
      hands: mj.seats.map((seat, i) => seat.hand.map((tile) => i === 0 ? piece(tile) : null)),
      played: [...mj.discards.slice(-17).map(piece), ...(mjTableMove?.seat === 0 ? [piece(mjTableMove.tile)] : [])],
      movingSeat: mjTableMove?.seat ?? 0,
    };
  }, [mj, mjTableMove]);
  const flashMjBanner = (text: string) => {
    setMjBanner(text);
    window.setTimeout(() => setMjBanner((cur) => (cur === text ? null : cur)), 1350);
  };
  const switchMahjong = (rule: MahjongRule) => {
    setBoardGame(rule === "guangdong" ? "gd_mj" : "fc_mj");
    setMjBusySeat(null);
    setMjTableMove(null);
    setMjBanner(null);
    setMj(createMahjongGame(rule));
    playTileClack(0);
    playTileClack(0.08);
  };
  const handleMahjongDiscard = (idx: number) => {
    if (mjBusySeat !== null) return;
    playTileClack(0);
    const next = discardMahjongTile(mj, idx);
    if (next === mj || mj.hand[idx] === undefined) return;
    setMjTableMove({ seat: 0, tile: mj.hand[idx]! });
    // Staggered 3-seat AI turn rhythm (南家 -> 西家 -> 北家) so it feels like a real 4-player table!
    setMjBusySeat(1);
    playTileClack(0.24);
    window.setTimeout(() => {
      setMjBusySeat(2);
      playTileClack(0);
    }, 260);
    window.setTimeout(() => {
      setMjBusySeat(3);
      playTileClack(0);
    }, 520);
    window.setTimeout(() => {
      setMjBusySeat(null);
      const aiSeats = next.seats.filter((seat, i) => i !== 0 && seat.discards.length > mj.seats[i]!.discards.length);
      const lastAi = aiSeats.at(-1);
      const aiTile = lastAi?.discards.at(-1);
      setMjTableMove(lastAi && aiTile !== undefined ? { seat: next.seats.indexOf(lastAi), tile: aiTile } : null);
      setMj(next);
      if (next.over && !next.won && next.winnerSeat !== null) {
        flashMjBanner(next.winType === "ron" ? "💥 点炮胡牌！" : "🤖 对手自摸！");
      } else if (next.pendingClaim) {
        flashMjBanner(next.pendingClaim.canHu ? "⚡ 可点炮胡！" : next.pendingClaim.canKong ? "⚡ 可明杠！" : next.pendingClaim.canPong ? "⚡ 可碰牌！" : "⚡ 可吃牌！");
      } else if (next.status.includes("碰了你的")) {
        playMahjongCall("pong");
        flashMjBanner("📣 对手碰牌！");
      }
    }, 760);
  };

  // Gomoku 15x15
  const [gomoku, setGomoku] = useState<number[]>(() => new Array(15 * 15).fill(0));
  const [gomokuMsg, setGomokuMsg] = useState("执黑先行，15×15 标准棋盘连五获胜（支持胜负高亮与平局判定）！");
  const [gomokuOver, setGomokuOver] = useState(false);
  const [gomokuWinLine, setGomokuWinLine] = useState<number[]>([]);
  const [gomokuLastMove, setGomokuLastMove] = useState<number | null>(null);

  // Go 9x9
  const [goBoard, setGoBoard] = useState<number[]>(() => new Array(9 * 9).fill(0));
  const [goCaptures, setGoCaptures] = useState({ black: 0, white: 0 });
  const [goMsg, setGoMsg] = useState("9×9 围棋实战：支持真实气数计算与提子吃子！");

  // Xiangqi 9x10
  const [xq, setXq] = useState<string[]>(() => createInitialXiangqi());
  const [xqSel, setXqSel] = useState<number | null>(null);
  const [xqOver, setXqOver] = useState(false);
  const [xqMsg, setXqMsg] = useState("红方先行，点击棋子走子（含蹩马腿/塞象眼/炮翻山规则）。");

  // Chess 8x8
  const [ch, setCh] = useState<string[]>(() => createInitialChess());
  const [chSel, setChSel] = useState<number | null>(null);
  const [chOver, setChOver] = useState(false);
  const [chMsg, setChMsg] = useState("白方先行，点击棋子与 AI 对弈国际象棋。");

  const strategyTableFrame = useMemo(() => {
    const makeStones = (board: number[]) => board.map((v) => v ? {
      label: "", color: "", model: "GoStone", seat: v === 1 ? 0 : 1, tint: v === 1 ? "#191d25" : "#efe7d5",
    } : null);
    const kind: "chess" | "xiangqi" | "stones" = boardGame === "chess" ? "chess" : boardGame === "xiangqi" ? "xiangqi" : "stones";
    const cells = kind === "stones" ? makeStones(boardGame === "go" ? goBoard : gomoku)
      : (kind === "xiangqi" ? xq : ch).map((code) => {
          if (code === ".") return null;
          const seat = code === code.toUpperCase() ? 0 : 1;
          return {
            label: kind === "xiangqi" ? xiangqiGlyph(code) : "",
            color: seat === 0 ? "#a41f12" : "#18202a",
            model: kind === "xiangqi" ? "XiangqiDisc" : `Chess_${code.toUpperCase()}`,
            tint: kind === "chess" ? (seat === 0 ? "#e8d7b7" : "#2e2621") : undefined,
            seat,
          };
        });
    const columns = boardGame === "gomoku" ? 15 : boardGame === "chess" ? 8 : 9;
    return { hands: [[], []], played: [], movingSeat: 0, grid: { cells, columns, rows: cells.length / columns, kind } };
  }, [boardGame, gomoku, goBoard, ch, xq]);

  // Hybrid AI NPC Chat
  const [chatInput, setChatInput] = useState("");
  const [chatLog, setChatLog] = useState<Array<{ who: string; text: string }>>([]);
  const [chatBusy, setChatBusy] = useState(false);
  const [tradeCargo, setTradeCargo] = useState<TradeCargoMap>(() => loadTradeCargo());
  const [tradeMsg, setTradeMsg] = useState<string>("");

  // 1. Real Venue Mini-Games (Cocktail Mixology / Rhythm Beat / Acupoint-Tea Timing Bar)
  const [venueGame, setVenueGame] = useState<{
    kind: "bar" | "rhythm" | "timing";
    title: string;
    cost: number;
    mood: number;
    energy: number;
    recipe?: CocktailRecipe;
    picked: string[];
    round: number;
    maxRounds: number;
    score: number;
    log: string;
  } | null>(null);
  const [timingPos, setTimingPos] = useState(50);

  // 5. Real Campus Exam & Interactive Romantic Date State
  const [activeExam, setActiveExam] = useState<{
    course: (typeof GBA_CAMPUS_COURSES)[number];
    qIdx: number;
    correct: number;
    feedback: string;
  } | null>(null);
  const [activeDate, setActiveDate] = useState<{
    companion: (typeof GBA_COMPANIONS)[number];
    step: number;
    totalDelta: number;
    feedback: string;
  } | null>(null);

  useEffect(() => {
    if (!open || !venueGame || venueGame.kind === "bar") return;
    let raf = 0;
    const t0 = performance.now();
    const speed = venueGame.kind === "rhythm" ? 0.0042 : 0.0030;
    const tick = (now: number) => {
      const p = 50 + Math.sin((now - t0) * speed) * 48;
      setTimingPos(p);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [open, venueGame?.kind, venueGame?.round]);

  if (!open) return null;

  const npcTarget = nearbyNpc ?? { name: "小美", job: "产品经理", rel: 25 };
  const npcUtil = evaluateNpcUtility({
    npcName: npcTarget.name,
    job: npcTarget.job,
    cityLabel,
    hour,
    weather,
    wantedStars,
    playerJobLabel: activeRoute?.spec.name,
    relScore: npcTarget.rel,
    recentMemories: chatLog.map((c) => c.text),
  });

  const handleGomokuClick = (r: number, c: number) => {
    if (gomokuOver || gomoku[r * 15 + c] !== 0) return;
    playWoodStoneTap();
    const next = [...gomoku];
    next[r * 15 + c] = 1;
    setGomokuLastMove(r * 15 + c);
    const pWin = getGomokuWinLine(next, 15, r, c, 1);
    if (pWin) {
      playWinFanfare();
      setGomoku(next);
      setGomokuWinLine(pWin);
      setGomokuOver(true);
      setGomokuMsg(`🏆 黑方五连胜出（${pWin.length}连珠）！奖金 +¥260`);
      onBoardGameReward(260, "🏆 五子棋击败 AI 棋手！奖金 +¥260");
      return;
    }
    if (isGomokuDraw(next)) {
      setGomoku(next);
      setGomokuOver(true);
      setGomokuMsg("🤝 棋盘已满，双方握手言和（平局）！");
      return;
    }
    const ai = pickGomokuAiMove(next, 15);
    if (ai) {
      next[ai[0] * 15 + ai[1]] = 2;
      setGomokuLastMove(ai[0] * 15 + ai[1]);
      const aiWin = getGomokuWinLine(next, 15, ai[0], ai[1], 2);
      if (aiWin) {
        setGomoku(next);
        setGomokuWinLine(aiWin);
        setGomokuOver(true);
        setGomokuMsg("🤖 白方 AI 连成五子胜出！点击「重开」再战！");
        return;
      }
      if (isGomokuDraw(next)) {
        setGomoku(next);
        setGomokuOver(true);
        setGomokuMsg("🤝 棋盘已满，双方握手言和（平局）！");
        return;
      }
    }
    setGomoku(next);
    setGomokuMsg("轮到你（黑方）落子，连成五子即胜！");
  };

  const handleGoClick = (r: number, c: number) => {
    const res = playGoMove(goBoard, 9, r, c, 1);
    if (!res) {
      setGoMsg("⚠️ 该点为禁着点或已有棋子，请选择其他交叉点。");
      return;
    }
    playWoodStoneTap();
    let nextB = res.board;
    let bCap = goCaptures.black + res.captured;
    let wCap = goCaptures.white;
    const ai = pickGoAiMove(nextB, 9);
    if (ai) {
      nextB = ai.board;
      wCap += ai.captured;
    }
    setGoBoard(nextB);
    setGoCaptures({ black: bCap, white: wCap });
    setGoMsg(`黑提子 ${bCap} · 白提子 ${wCap}（点击「数目结算」判胜负）`);
  };

  const handleXqClick = (idx: number) => {
    if (xqOver) return;
    const piece = xq[idx]!;
    if (xqSel !== null) {
      const legal = getXiangqiMoves(xq, xqSel);
      if (legal.includes(idx)) {
        playWoodStoneTap();
        const next = [...xq];
        const captured = next[idx]!;
        next[idx] = next[xqSel]!;
        next[xqSel] = ".";
        setXqSel(null);
        if (captured === "k") {
          setXq(next);
          setXqOver(true);
          setXqMsg("🏆 将死黑将！中国象棋大胜 +¥320！");
          onBoardGameReward(320, "🏆 中国象棋将死黑将！奖金 +¥320");
          return;
        }
        const ai = pickXiangqiAiMove(next);
        if (ai) {
          const aiCap = next[ai.to]!;
          next[ai.to] = next[ai.from]!;
          next[ai.from] = ".";
          if (aiCap === "K") {
            setXqOver(true);
            setXqMsg("🤖 红帅被擒！黑方胜出，点击重开再战！");
          }
        }
        setXq(next);
        return;
      }
    }
    if (piece !== "." && piece === piece.toUpperCase()) setXqSel(idx);
    else setXqSel(null);
  };

  const handleChClick = (idx: number) => {
    if (chOver) return;
    const piece = ch[idx]!;
    if (chSel !== null) {
      const legal = getChessMoves(ch, chSel);
      if (legal.includes(idx)) {
        playWoodStoneTap();
        const next = [...ch];
        const captured = next[idx]!;
        let moved = next[chSel]!;
        if (moved === "P" && Math.floor(idx / 8) === 0) moved = "Q";
        next[idx] = moved;
        next[chSel] = ".";
        setChSel(null);
        if (captured === "k") {
          setCh(next);
          setChOver(true);
          setChMsg("🏆 Checkmate！国际象棋获胜 +¥320！");
          onBoardGameReward(320, "🏆 国际象棋击败 AI！奖金 +¥320");
          return;
        }
        const ai = pickChessAiMove(next);
        if (ai) {
          const aiCap = next[ai.to]!;
          let aiMoved = next[ai.from]!;
          if (aiMoved === "p" && Math.floor(ai.to / 8) === 7) aiMoved = "q";
          next[ai.to] = aiMoved;
          next[ai.from] = ".";
          if (aiCap === "K") {
            setChOver(true);
            setChMsg("🤖 白王被将死！黑方胜出，点击重开再战！");
          }
        }
        setCh(next);
        return;
      }
    }
    if (piece !== "." && piece === piece.toUpperCase()) setChSel(idx);
    else setChSel(null);
  };

  const sendNpcChat = async () => {
    if (!chatInput.trim() || chatBusy) return;
    const text = chatInput.trim();
    setChatInput("");
    setChatLog((prev) => [...prev, { who: "你", text }]);
    setChatBusy(true);
    const res = await generateHybridNpcReply(
      {
        npcName: npcTarget.name,
        job: npcTarget.job,
        cityLabel,
        hour,
        weather,
        wantedStars,
        playerJobLabel: activeRoute?.spec.name,
        relScore: npcTarget.rel,
        recentMemories: chatLog.map((c) => c.text),
      },
      text,
    );
    setChatLog((prev) => [...prev, { who: `${npcTarget.name} (${res.source === "llm" ? "AI大模型" : "智能脑"})`, text: res.reply }]);
    setChatBusy(false);
  };

  const mjWilds = mj.rule === "fengcheng" && mj.shangJing !== null ? [mj.shangJing] : [];
  const mjCanWin = !mj.won && canWinMahjong(mj.hand, mjWilds);

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1200,
        background: "rgba(2, 6, 23, 0.72)",
        backdropFilter: "blur(8px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
    >
      <div
        style={{
          width: "min(920px, 96vw)",
          maxHeight: "88vh",
          overflowY: "auto",
          background: "#0f172a",
          color: "#f8fafc",
          borderRadius: 16,
          border: "1px solid rgba(148,163,184,0.28)",
          padding: 18,
          boxShadow: "0 24px 64px rgba(0,0,0,0.55)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <div style={{ fontSize: 18, fontWeight: 700 }}>🌟 湾区人生 · 全玩法中心（赛事 / 全职业 / 娱乐 / 棋牌 / 智能NPC）</div>
          <button type="button" onClick={onClose} style={{ ...btnStyle, background: "#334155" }}>✕ 关闭</button>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 16 }}>
          {([
            ["racing", "🪂 滑翔与赛马"],
            ["career", "💼 全职业路线"],
            ["venues", "🍸 娱乐场所"],
            ["boardgames", "🀄 真实棋牌"],
            ["ai_npc", "🤖 智能 NPC"],
            ["life_campus", "🎓 校园·人生·特色厅"],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              style={{
                ...btnStyle,
                background: tab === id ? "linear-gradient(135deg,#0284c7,#2563eb)" : "#1e293b",
                border: tab === id ? "1px solid #38bdf8" : "1px solid rgba(148,163,184,0.2)",
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "racing" && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12 }}>
            <div style={cardStyle}>
              <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 6 }}>🪂 真实高山滑翔竞速赛</div>
              <p style={{ fontSize: 13, color: "#cbd5e1", margin: "0 0 10px" }}>从海拔 +135m 高山起飞，穿过 8 道热气流黄金圆环，吃上升气流俯冲冲线（冠军 +¥1,800）。</p>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" style={btnStyle} onClick={() => { onStartAlpineGlideRace(); onClose(); }}>🏁 开始高山滑翔赛</button>
                <button type="button" style={{ ...btnStyle, background: "#0f766e" }} onClick={() => { onStartParagliderVehicle(); onClose(); }}>🪂 滑翔伞自由载具</button>
              </div>
            </div>
            <div style={cardStyle}>
              <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 6 }}>✈️ 420m 飞机高空跳伞（普通跳伞 & 翼装跳伞）</div>
              <p style={{ fontSize: 13, color: "#cbd5e1", margin: "0 0 10px" }}>搭乘双发涡桨跳伞专机升至 420m 高空，站上舱门踏板按 Space 跃出！支持自由落体或翼装滑翔，按 P 展开 7 气室方伞瞄准地面靶心着陆（靶心 +¥1,800）。</p>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" style={{ ...btnStyle, background: "#0284c7" }} onClick={() => { onStartPlaneSkydive(); onClose(); }}>✈️ 飞机高空跳伞</button>
                <button type="button" style={{ ...btnStyle, background: "#e11d48" }} onClick={() => { onStartPlaneWingsuit(); onClose(); }}>🦅 飞机翼装跳伞</button>
              </div>
            </div>
            <div style={cardStyle}>
              <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 6 }}>🦅 极限翼装飞行（穿环赛 & 自由飞）</div>
              <p style={{ fontSize: 13, color: "#cbd5e1", margin: "0 0 10px" }}>穿戴高空蝙蝠翼装，以 165–220 km/h 极速贴楼俯冲、侧倾压弯穿越 8 道热气流圆环（冠军 +¥2,200）。</p>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" style={{ ...btnStyle, background: "#dc2626" }} onClick={() => { onStartWingsuitRace(); onClose(); }}>🦅 开启翼装穿环赛</button>
                <button type="button" style={{ ...btnStyle, background: "#4338ca" }} onClick={() => { onStartWingsuitFree(); onClose(); }}>🦅 翼装自由飞行</button>
              </div>
            </div>
            <div style={cardStyle}>
              <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 6 }}>🐎 真实沙田/跑马地赛马比赛</div>
              <p style={{ fontSize: 13, color: "#cbd5e1", margin: "0 0 10px" }}>驾驭 3D 骨骼纯血骏马与 3 匹 AI 赛马同场 400m 草道竞速，控制耐力与策马冲刺（冠军 +¥2,400）。</p>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" style={btnStyle} onClick={() => { onStartHorseRace(); onClose(); }}>🏆 开启赛马比赛</button>
                <button type="button" style={{ ...btnStyle, background: "#b45309" }} onClick={() => { onStartHorseRide(); onClose(); }}>🐎 召唤骏马载具</button>
              </div>
            </div>
            <div style={cardStyle}>
              <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 6 }}>🏝️ 孤岛求生 & 🌲 密林荒野求生（完整 3D 玩法）</div>
              <p style={{ fontSize: 13, color: "#cbd5e1", margin: "0 0 10px" }}>实时生命/饱食/水分/体温监控！在 3D 热带荒岛或岭南密林中按 F 采集木材/石块/椰子/山泉，亲手搭建 3D 篝火、庇护所与净水器，驱赶野兽并点燃求救信号弹撤离（+¥3,500）。</p>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" style={{ ...btnStyle, background: "#0d9488" }} onClick={() => { onStartIslandSurvival?.(); onClose(); }}>🏝️ 开始孤岛求生</button>
                <button type="button" style={{ ...btnStyle, background: "#15803d" }} onClick={() => { onStartForestSurvival?.(); onClose(); }}>🌲 开始密林求生</button>
              </div>
            </div>
          </div>
        )}

        {tab === "career" && (
          <div style={{ display: "grid", gap: 12 }}>
            {activeRoute && (
              <div style={{ ...cardStyle, borderColor: "#38bdf8", background: "rgba(14,116,144,0.22)" }}>
                <div style={{ fontWeight: 700, marginBottom: 6 }}>
                  当前执行：{activeRoute.spec.emoji} {activeRoute.spec.name}（已完成 {activeRoute.completedCount}/{activeRoute.stops.length} · 累计 +¥{activeRoute.totalEarned}）
                </div>
                {activeRoute.stops[activeRoute.currentIndex] ? (
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                    <div style={{ fontSize: 13, color: "#e2e8f0" }}>
                      下一站：<b>{activeRoute.stops[activeRoute.currentIndex]!.title}</b>（{activeRoute.stops[activeRoute.currentIndex]!.unitLabel}）
                    </div>
                    <button type="button" style={{ ...btnStyle, background: "#16a34a" }} onClick={onCompleteCareerStop}>
                      ✅ {activeRoute.stops[activeRoute.currentIndex]!.actionLabel}
                    </button>
                  </div>
                ) : (
                  <div style={{ fontSize: 13, color: "#86efac" }}>🎉 本轮路线全部完成！可随时开启下一轮或切换职业。</div>
                )}
              </div>
            )}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))", gap: 10 }}>
              {CAREER_ROUTE_SPECS.map((spec) => (
                <div key={spec.jobId} style={cardStyle}>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>{spec.emoji} {spec.name}</div>
                  <div style={{ fontSize: 12, color: "#cbd5e1", margin: "4px 0 10px" }}>{spec.summary}</div>
                  <button type="button" style={btnStyle} onClick={() => onStartCareerRoute(spec.jobId)}>
                    ▶ 开启真实街区模拟路线
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "venues" && (
          <div style={{ display: "grid", gap: 12 }}>
            {venueGame && (
              <div style={{ ...cardStyle, background: "linear-gradient(145deg, rgba(49,46,129,0.92), rgba(15,23,42,0.95))", border: "2px solid #818cf8" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <div style={{ fontSize: 15, fontWeight: 800, color: "#fde047" }}>🎮 实时场所玩法：{venueGame.title}</div>
                  <button type="button" style={{ ...btnStyle, background: "#475569", padding: "4px 10px", fontSize: 12 }} onClick={() => setVenueGame(null)}>退出</button>
                </div>
                <div style={{ fontSize: 12, color: "#e0e7ff", marginBottom: 10 }}>{venueGame.log}</div>

                {venueGame.kind === "bar" && venueGame.recipe && (
                  <div style={{ display: "grid", gap: 8 }}>
                    <div style={{ fontSize: 13, color: "#93c5fd" }}>
                      客人点单：<b>🍸 {venueGame.recipe.name}</b> · 配方需要：<b>{venueGame.recipe.ingredients.join(" + ")}</b>
                    </div>
                    <div style={{ fontSize: 12, color: "#fde68a" }}>
                      已加入摇酒壶（{venueGame.picked.length}/3）：{venueGame.picked.join(" + ") || "请从下方酒架挑选 3 种原料"}
                    </div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {BAR_INGREDIENTS.map((ing) => {
                        const sel = venueGame.picked.includes(ing);
                        return (
                          <button
                            key={ing}
                            type="button"
                            onClick={() => {
                              const nextPicked = sel
                                ? venueGame.picked.filter((x) => x !== ing)
                                : venueGame.picked.length < 3
                                  ? [...venueGame.picked, ing]
                                  : venueGame.picked;
                              setVenueGame({ ...venueGame, picked: nextPicked });
                            }}
                            style={{
                              padding: "6px 10px",
                              borderRadius: 8,
                              border: sel ? "2px solid #facc15" : "1px solid #64748b",
                              background: sel ? "rgba(250,204,21,0.22)" : "#1e293b",
                              color: "#fff",
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: "pointer",
                            }}
                          >
                            {ing}
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      disabled={venueGame.picked.length < 3}
                      style={{ ...btnStyle, background: "#f59e0b", color: "#0f172a", opacity: venueGame.picked.length < 3 ? 0.5 : 1, width: "fit-content" }}
                      onClick={() => {
                        const res = scoreCocktailMix(venueGame.recipe!, venueGame.picked);
                        const bonusMood = res.exact ? venueGame.mood + 10 : Math.max(8, Math.round(venueGame.mood * (res.matched / 3)));
                        const msg = res.exact
                          ? `🍸 完美调制【${venueGame.recipe!.name}】！调酒师点赞免单一半，心情 +${bonusMood}！`
                          : `🍸 调酒完成（命中 ${res.matched}/3 原料），微醺体验心情 +${bonusMood}`;
                        onVenueActivity(res.exact ? Math.round(venueGame.cost * 0.5) : venueGame.cost, bonusMood, venueGame.energy, msg);
                        setVenueGame(null);
                      }}
                    >
                      🥂 摇匀出杯！
                    </button>
                  </div>
                )}

                {(venueGame.kind === "rhythm" || venueGame.kind === "timing") && (
                  <div style={{ display: "grid", gap: 10 }}>
                    <div style={{ fontSize: 12, color: "#a5f3fc" }}>
                      进度：第 {venueGame.round}/{venueGame.maxRounds} 拍 · 当前得分：<b>{venueGame.score}</b>（光标滑入绿色黄金区时点击命中！）
                    </div>
                    <div style={{ position: "relative", height: 28, borderRadius: 999, background: "#0f172a", border: "1px solid #475569", overflow: "hidden" }}>
                      <div style={{ position: "absolute", left: "36%", width: "28%", top: 0, bottom: 0, background: "rgba(34,197,94,0.45)", borderLeft: "2px solid #4ade80", borderRight: "2px solid #4ade80" }} />
                      <div style={{ position: "absolute", left: `calc(${timingPos.toFixed(1)}% - 7px)`, top: 2, width: 14, height: 22, borderRadius: 6, background: "#facc15", boxShadow: "0 0 10px #facc15" }} />
                    </div>
                    <button
                      type="button"
                      style={{ ...btnStyle, background: venueGame.kind === "rhythm" ? "#ec4899" : "#10b981", width: "fit-content", padding: "8px 20px" }}
                      onClick={() => {
                        const hit = evaluateTimingBar(timingPos, 36, 64);
                        playClubBeat(hit.grade);
                        const nextScore = venueGame.score + hit.points;
                        if (venueGame.round >= venueGame.maxRounds) {
                          const ratio = nextScore / (venueGame.maxRounds * 100);
                          const finalMood = Math.round(venueGame.mood * (0.6 + ratio * 0.7));
                          const finalEnergy = venueGame.energy > 0 ? Math.round(venueGame.energy * (0.65 + ratio * 0.6)) : venueGame.energy;
                          onVenueActivity(
                            venueGame.cost,
                            finalMood,
                            finalEnergy,
                            `✨ 【${venueGame.title}】完成（总分 ${nextScore}）！心情 +${finalMood}${finalEnergy > 0 ? ` · 精力 +${finalEnergy}` : ""}`,
                          );
                          setVenueGame(null);
                        } else {
                          setVenueGame({
                            ...venueGame,
                            round: venueGame.round + 1,
                            score: nextScore,
                            log: `${hit.label}（+${hit.points} 分）— 准备第 ${venueGame.round + 1} 拍！`,
                          });
                        }
                      }}
                    >
                      {venueGame.kind === "rhythm" ? "🎵 踩点出招！" : "🌿 精准按压 / 出汤！"}
                    </button>
                  </div>
                )}
              </div>
            )}

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12 }}>
              {ENTERTAINMENT_VENUES.map((v) => (
                <div key={v.id} style={cardStyle}>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>{v.emoji} {v.name}</div>
                  <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 4 }}>{v.district}</div>
                  <div style={{ fontSize: 12, color: "#cbd5e1", marginBottom: 10 }}>{v.description}</div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {v.activities.map((a) => (
                      <button
                        key={a.label}
                        type="button"
                        style={{ ...btnStyle, background: "#334155", textAlign: "left" }}
                        onClick={() => {
                          if (v.id === "mahjong_parlor" && a.cost === 0) {
                            setTab("boardgames");
                            return;
                          }
                          if (v.id === "craft_bar") {
                            const rec = VENUE_COCKTAIL_RECIPES[Math.floor(Math.random() * VENUE_COCKTAIL_RECIPES.length)]!;
                            setVenueGame({
                              kind: "bar",
                              title: `${v.name} · 调酒台`,
                              cost: a.cost,
                              mood: a.mood,
                              energy: a.energy,
                              recipe: rec,
                              picked: [],
                              round: 1,
                              maxRounds: 1,
                              score: 0,
                              log: "按客人点单配方挑选正确的 3 种原料并摇匀出杯！",
                            });
                          } else if (v.id === "nightclub" || v.id === "dance_hall") {
                            if (onStart3dDanceFloor) {
                              onStart3dDanceFloor(v.name);
                              onClose();
                              return;
                            }
                            setVenueGame({
                              kind: "rhythm",
                              title: `${v.name} · 节拍舞池`,
                              cost: a.cost,
                              mood: a.mood,
                              energy: a.energy,
                              picked: [],
                              round: 1,
                              maxRounds: 4,
                              score: 0,
                              log: "跟着电音/迪斯科节拍，在光标进入绿色黄金区时点击踩点（共 4 拍）！",
                            });
                          } else {
                            setVenueGame({
                              kind: "timing",
                              title: `${v.name} · ${a.label}`,
                              cost: a.cost,
                              mood: a.mood,
                              energy: a.energy,
                              picked: [],
                              round: 1,
                              maxRounds: 3,
                              score: 0,
                              log: "精准把控穴位力度 / 工夫茶水温，在绿色区间点击命中（共 3 次）！",
                            });
                          }
                        }}
                      >
                        {a.label} {a.cost > 0 ? `(¥${a.cost} · 互动玩法)` : "(进入四人牌桌)"}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "boardgames" && (
          <div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
              <button type="button" style={{ ...btnStyle, background: boardGame === "gd_mj" ? "#0284c7" : "#334155" }} onClick={() => switchMahjong("guangdong")}>🀄 广东麻将</button>
              <button type="button" style={{ ...btnStyle, background: boardGame === "fc_mj" ? "#0284c7" : "#334155" }} onClick={() => switchMahjong("fengcheng")}>🔥 丰城麻将(上下精)</button>
              <button type="button" style={{ ...btnStyle, background: boardGame === "gomoku" ? "#0284c7" : "#334155" }} onClick={() => setBoardGame("gomoku")}>⚫ 五子棋</button>
              <button type="button" style={{ ...btnStyle, background: boardGame === "go" ? "#0284c7" : "#334155" }} onClick={() => setBoardGame("go")}>⚪ 围棋(9×9)</button>
              <button type="button" style={{ ...btnStyle, background: boardGame === "xiangqi" ? "#0284c7" : "#334155" }} onClick={() => setBoardGame("xiangqi")}>🏮 中国象棋</button>
              <button type="button" style={{ ...btnStyle, background: boardGame === "chess" ? "#0284c7" : "#334155" }} onClick={() => setBoardGame("chess")}>♛ 国际象棋</button>
            </div>

            {(boardGame === "gd_mj" || boardGame === "fc_mj") && (() => {
              const anKongTiles = getPlayerAnKongTiles(mj);
              const claim = mj.pendingClaim;
              const topSeat = mj.seats[2]; // 西家（对家）
              const leftSeat = mj.seats[3]; // 北家（上家）
              const rightSeat = mj.seats[1]; // 南家（下家）
              const meSeat = mj.seats[0]; // 东家（你）
              const wilds = mj.rule === "fengcheng" && mj.shangJing !== null ? [mj.shangJing] : [];
              const tenpaiTiles = meSeat.hand.length % 3 === 1 ? getMahjongWaitingTiles(meSeat.hand, wilds) : [];
              const renderMiniTile = (t: number, k: string | number) => (
                <span
                  key={k}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    minWidth: 24,
                    height: 30,
                    padding: "0 3px",
                    borderRadius: 4,
                    background: "linear-gradient(180deg, #ffffff, #e2e8f0)",
                    color: mahjongTileColor(t),
                    border: "1px solid #94a3b8",
                    boxShadow: "0 2px 0 #0f766e",
                    fontWeight: 800,
                    fontSize: 11,
                  }}
                >
                  {mahjongTileLabel(t)}
                </span>
              );
              const renderTileBacks = (count: number, vertical = false) => (
                <div style={{ display: "flex", flexDirection: vertical ? "column" : "row", gap: 2, justifyContent: "center", flexWrap: "wrap" }}>
                  {Array.from({ length: Math.min(count, 13) }).map((_, i) => (
                    <span
                      key={i}
                      style={{
                        display: "inline-block",
                        width: vertical ? 18 : 13,
                        height: vertical ? 10 : 18,
                        borderRadius: 3,
                        background: "linear-gradient(135deg, #10b981, #047857)",
                        border: "1px solid #a7f3d0",
                        boxShadow: "0 1px 2px rgba(0,0,0,0.4)",
                      }}
                    />
                  ))}
                </div>
              );
              return (
              <div style={{ ...cardStyle, background: "radial-gradient(circle at 50% 45%, #065f46, #022c22)", border: "2px solid #047857", boxShadow: "inset 0 0 36px rgba(0,0,0,0.55)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                  <div style={{ fontSize: 13, color: "#fde68a", fontWeight: 700 }}>{mj.status}</div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {(mjCanWin || claim?.canHu) && !mj.over && (
                      <button
                        type="button"
                        style={{ ...btnStyle, background: "#dc2626" }}
                        onClick={() => {
                          const next = declareMahjongWin(mj);
                          setMj(next);
                          if (next.won) {
                            playMahjongCall("hu");
                            flashMjBanner("🎉 雀神胡牌！");
                            onBoardGameReward(next.payout, next.status);
                          }
                        }}
                      >
                        🎉 {claim?.canHu ? "点炮胡牌！" : "自摸胡牌！"}
                      </button>
                    )}
                    {anKongTiles.map((t) => (
                      <button
                        key={`ankong-${t}`}
                        type="button"
                        style={{ ...btnStyle, background: "#d97706" }}
                        onClick={() => setMj(declareMahjongAnKong(mj, t))}
                      >
                        📣 暗杠【{mahjongTileLabel(t)}】
                      </button>
                    ))}
                    <button type="button" style={{ ...btnStyle, background: "#475569" }} onClick={() => setMj(createMahjongGame(mj.rule))}>🔄 再来一局</button>
                  </div>
                </div>

                <Suspense fallback={null}>
                  <TableGameStage mode="mahjong" frame={mjTableFrame} />
                </Suspense>
                {/* Real 4-Player Green Felt Mahjong Tabletop */}
                <div style={{ display: "grid", gridTemplateColumns: "155px 1fr 155px", gap: 8, alignItems: "center", marginBottom: 10 }}>
                  <div />
                  {/* Top: 西家（对家） */}
                  <div style={{ padding: "6px 10px", borderRadius: 10, background: "rgba(2,44,34,0.72)", border: mj.winnerSeat === 2 ? "2px solid #facc15" : "1px solid rgba(110,231,183,0.28)", textAlign: "center" }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: "#e2e8f0", marginBottom: 4 }}>
                      {topSeat.wind}家 · {topSeat.name} · ¥{topSeat.score}（{topSeat.hand.length}张）
                    </div>
                    {renderTileBacks(topSeat.hand.length, false)}
                    {topSeat.melds.length > 0 && (
                      <div style={{ display: "flex", gap: 4, justifyContent: "center", marginTop: 4, flexWrap: "wrap" }}>
                        {topSeat.melds.map((m, mi) => <span key={mi} style={{ fontSize: 10, padding: "1px 5px", borderRadius: 4, background: "#0f172a", color: "#fde047" }}>碰[{m.tiles.map(mahjongTileLabel).join("")}]</span>)}
                      </div>
                    )}
                    <div style={{ display: "flex", gap: 3, justifyContent: "center", flexWrap: "wrap", marginTop: 5 }}>
                      {topSeat.discards.slice(-10).map((t, di) => renderMiniTile(t, `td-${di}`))}
                    </div>
                  </div>
                  <div />

                  {/* Left: 北家（上家） */}
                  <div style={{ padding: "8px 8px", borderRadius: 10, background: "rgba(2,44,34,0.72)", border: mj.winnerSeat === 3 ? "2px solid #facc15" : "1px solid rgba(110,231,183,0.28)" }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: "#e2e8f0" }}>{leftSeat.wind}家 · {leftSeat.name}</div>
                    <div style={{ fontSize: 11, color: "#93c5fd", marginBottom: 4 }}>¥{leftSeat.score} · {leftSeat.hand.length}张</div>
                    <div style={{ display: "flex", gap: 6, alignItems: "flex-start" }}>
                      {renderTileBacks(Math.min(leftSeat.hand.length, 9), true)}
                      <div style={{ display: "flex", gap: 3, flexWrap: "wrap", flex: 1 }}>
                        {leftSeat.melds.map((m, mi) => <span key={`lm-${mi}`} style={{ fontSize: 10, padding: "1px 4px", borderRadius: 4, background: "#0f172a", color: "#fde047" }}>碰{mahjongTileLabel(m.tiles[0]!)}</span>)}
                        {leftSeat.discards.slice(-8).map((t, di) => renderMiniTile(t, `ld-${di}`))}
                      </div>
                    </div>
                  </div>

                  {/* Center Compass + Wall + Turn Indicator + Claim Prompt Bar */}
                  <div style={{ padding: 12, borderRadius: 12, background: "rgba(4,47,46,0.82)", border: "1px solid rgba(110,231,183,0.38)", textAlign: "center" }}>
                    {mjBanner && (
                      <div style={{ marginBottom: 8, padding: "5px 14px", borderRadius: 999, background: "linear-gradient(90deg, #dc2626, #f59e0b)", color: "#fff", fontWeight: 900, fontSize: 14, display: "inline-block", boxShadow: "0 0 18px rgba(245,158,11,0.65)" }}>
                        {mjBanner}
                      </div>
                    )}
                    {mjBusySeat !== null && (
                      <div style={{ marginBottom: 6, fontSize: 12, color: "#38bdf8", fontWeight: 800 }}>
                        ⏳ {mj.seats[mjBusySeat]!.wind}家【{mj.seats[mjBusySeat]!.name}】思考出牌中…
                      </div>
                    )}
                    <div style={{ display: "inline-flex", alignItems: "center", gap: 10, padding: "4px 12px", borderRadius: 999, background: "rgba(15,23,42,0.8)", border: "1px solid rgba(250,204,21,0.35)", fontSize: 12, fontWeight: 800, color: "#a7f3d0" }}>
                      <span>{mj.rule === "fengcheng" ? "🔥 丰城精牌" : "🀄 广东推倒胡"}</span>
                      <span style={{ color: "#fde047" }}>牌墙余 {mj.wall.length} 张</span>
                    </div>
                    {mj.rule === "fengcheng" && mj.shangJing !== null && (
                      <div style={{ fontSize: 12, color: "#fde047", marginTop: 6 }}>
                        上精(百搭)：<b>{mahjongTileLabel(mj.shangJing)}</b> · 下精：<b>{mahjongTileLabel(mj.xiaJing!)}</b>
                      </div>
                    )}
                    {tenpaiTiles.length > 0 && !mj.over && (
                      <div style={{ marginTop: 6, fontSize: 12, color: "#4ade80", fontWeight: 700 }}>
                        🔥 已听牌！听：{tenpaiTiles.map(mahjongTileLabel).join("、")}
                      </div>
                    )}
                    {claim && !mj.over && (
                      <div style={{ marginTop: 8, padding: 8, borderRadius: 8, background: "rgba(15,23,42,0.9)", border: "2px solid #facc15" }}>
                        <div style={{ fontSize: 12, color: "#fde68a", marginBottom: 6 }}>
                          {mj.seats[claim.fromSeat].wind}家打出 <b style={{ fontSize: 14, color: "#fff" }}>【{mahjongTileLabel(claim.tile)}】</b>
                        </div>
                        <div style={{ display: "flex", gap: 6, justifyContent: "center", flexWrap: "wrap" }}>
                          {claim.canHu && (
                            <button type="button" style={{ ...btnStyle, background: "#dc2626", padding: "5px 12px" }} onClick={() => { const next = claimMahjongAction(mj, "hu"); setMj(next); if (next.won) onBoardGameReward(next.payout, next.status); }}>
                              🎉 胡
                            </button>
                          )}
                          {claim.canKong && (
                            <button type="button" style={{ ...btnStyle, background: "#d97706", padding: "5px 12px" }} onClick={() => { playMahjongCall("kong"); flashMjBanner("🔥 明杠！"); setMj(claimMahjongAction(mj, "kong")); }}>
                              杠
                            </button>
                          )}
                          {claim.canPong && (
                            <button type="button" style={{ ...btnStyle, background: "#2563eb", padding: "5px 12px" }} onClick={() => { playMahjongCall("pong"); flashMjBanner("📣 碰！"); setMj(claimMahjongAction(mj, "pong")); }}>
                              碰
                            </button>
                          )}
                          {claim.chiOptions.map((opt, oi) => (
                            <button key={`chi-${oi}`} type="button" style={{ ...btnStyle, background: "#059669", padding: "5px 10px" }} onClick={() => { playMahjongCall("chi"); flashMjBanner("📣 吃！"); setMj(claimMahjongAction(mj, "chi", opt)); }}>
                              吃({opt.map(mahjongTileLabel).join("")})
                            </button>
                          ))}
                          <button type="button" style={{ ...btnStyle, background: "#475569", padding: "5px 12px" }} onClick={() => setMj(claimMahjongAction(mj, "pass"))}>
                            过
                          </button>
                        </div>
                      </div>
                    )}
                    <div style={{ marginTop: 8 }}>
                      <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>你的牌河</div>
                      <div style={{ display: "flex", gap: 3, justifyContent: "center", flexWrap: "wrap", minHeight: 30 }}>
                        {meSeat.discards.slice(-12).map((t, di) => renderMiniTile(t, `md-${di}`))}
                      </div>
                    </div>
                  </div>

                  {/* Right: 南家（下家） */}
                  <div style={{ padding: "8px 8px", borderRadius: 10, background: "rgba(2,44,34,0.72)", border: mj.winnerSeat === 1 ? "2px solid #facc15" : "1px solid rgba(110,231,183,0.28)" }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: "#e2e8f0", textAlign: "right" }}>{rightSeat.wind}家 · {rightSeat.name}</div>
                    <div style={{ fontSize: 11, color: "#93c5fd", textAlign: "right", marginBottom: 4 }}>¥{rightSeat.score} · {rightSeat.hand.length}张</div>
                    <div style={{ display: "flex", gap: 6, alignItems: "flex-start" }}>
                      <div style={{ display: "flex", gap: 3, flexWrap: "wrap", flex: 1, justifyContent: "flex-end" }}>
                        {rightSeat.melds.map((m, mi) => <span key={`rm-${mi}`} style={{ fontSize: 10, padding: "1px 4px", borderRadius: 4, background: "#0f172a", color: "#fde047" }}>碰{mahjongTileLabel(m.tiles[0]!)}</span>)}
                        {rightSeat.discards.slice(-8).map((t, di) => renderMiniTile(t, `rd-${di}`))}
                      </div>
                      {renderTileBacks(Math.min(rightSeat.hand.length, 9), true)}
                    </div>
                  </div>
                </div>

                {/* Bottom: 东家（你）副露 + 3D象牙手感手牌 */}
                {meSeat.melds.length > 0 && (
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 8, fontSize: 12, color: "#a7f3d0" }}>
                    <span>你的副露：</span>
                    {meSeat.melds.map((m, mi) => (
                      <div key={mi} style={{ display: "flex", gap: 2, padding: "3px 6px", borderRadius: 6, background: "rgba(15,23,42,0.7)", border: "1px solid rgba(52,211,153,0.4)" }}>
                        {m.tiles.map((mt, mti) => renderMiniTile(mt, `mm-${mi}-${mti}`))}
                      </div>
                    ))}
                  </div>
                )}
                <div style={{ fontSize: 12, color: "#e2e8f0", marginBottom: 6 }}>
                  {meSeat.wind}家 · {meSeat.name} · 筹码 ¥{meSeat.score}（{meSeat.hand.length}张手牌{claim ? " · 请先选择上方 吃/碰/杠/胡/过" : mj.over ? " · 本局已结束" : " · 点击手牌打出"}）
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                  {meSeat.hand.map((tile, idx) => {
                    const isJing = mj.rule === "fengcheng" && (tile === mj.shangJing || tile === mj.xiaJing);
                    const isLastDrawn = mj.lastDrawnTile === tile && idx === meSeat.hand.lastIndexOf(tile);
                    return (
                      <button
                        key={`${tile}-${idx}`}
                        type="button"
                        aria-label={`打出${mahjongTileLabel(tile)}`}
                        disabled={Boolean(claim) || mj.over || mjBusySeat !== null}
                        onClick={() => handleMahjongDiscard(idx)}
                        style={{
                          width: 44,
                          height: 62,
                          marginLeft: isLastDrawn ? 10 : 0,
                          borderRadius: 8,
                          background: isJing ? "linear-gradient(180deg, #fef08a, #fde047)" : "linear-gradient(180deg, #ffffff, #e2e8f0)",
                          color: mahjongTileColor(tile),
                          border: isLastDrawn ? "2px solid #38bdf8" : isJing ? "2px solid #eab308" : "2px solid #cbd5e1",
                          boxShadow: "0 4px 0 #047857, 0 6px 12px rgba(0,0,0,0.4)",
                          fontWeight: 900,
                          fontSize: 15,
                          cursor: claim || mj.over ? "not-allowed" : "pointer",
                          opacity: claim || mj.over ? 0.72 : 1,
                          transform: isLastDrawn ? "translateY(-5px)" : "none",
                        }}
                      >
                        {mahjongTileLabel(tile)}
                      </button>
                    );
                  })}
                </div>
              </div>
              );
            })()}

            {boardGame !== "gd_mj" && boardGame !== "fc_mj" && (
              <Suspense fallback={null}>
                <TableGameStage key={boardGame} mode="board" frame={strategyTableFrame} />
              </Suspense>
            )}

            {boardGame === "gomoku" && (
              <div style={cardStyle}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: gomokuOver ? "#fde047" : "#e2e8f0" }}>{gomokuMsg}</span>
                  <button
                    type="button"
                    style={{ ...btnStyle, background: "#475569" }}
                    onClick={() => {
                      setGomoku(new Array(225).fill(0));
                      setGomokuOver(false);
                      setGomokuWinLine([]);
                      setGomokuLastMove(null);
                      setGomokuMsg("执黑先行，15×15 标准棋盘连五获胜（支持胜负高亮与平局判定）！");
                    }}
                  >
                    🔄 重开
                  </button>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(15, 24px)", gap: 0, background: "#d9a05b", padding: 8, width: "fit-content", borderRadius: 8, border: "2px solid #78350f" }}>
                  {gomoku.map((v, idx) => {
                    const r = Math.floor(idx / 15);
                    const c = idx % 15;
                    const isWinCell = gomokuWinLine.includes(idx);
                    const isLast = gomokuLastMove === idx;
                    const isStar = (r === 7 && c === 7) || ((r === 3 || r === 11) && (c === 3 || c === 11));
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleGomokuClick(r, c)}
                        style={{
                          width: 24,
                          height: 24,
                          position: "relative",
                          background: isWinCell ? "rgba(250,204,21,0.45)" : "transparent",
                          border: "1px solid rgba(120,53,15,0.45)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          cursor: gomokuOver || v !== 0 ? "default" : "pointer",
                          padding: 0,
                        }}
                      >
                        {v === 0 && isStar && (
                          <span style={{ width: 5, height: 5, borderRadius: "50%", background: "#78350f" }} />
                        )}
                        {v !== 0 && (
                          <span
                            style={{
                              width: 19,
                              height: 19,
                              borderRadius: "50%",
                              background: v === 1 ? "radial-gradient(circle at 35% 35%, #475569, #020617)" : "radial-gradient(circle at 35% 35%, #ffffff, #cbd5e1)",
                              boxShadow: isWinCell ? "0 0 0 2px #facc15, 0 0 8px #facc15" : "0 1px 3px rgba(0,0,0,0.45)",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            {isLast && <span style={{ width: 5, height: 5, borderRadius: "50%", background: "#ef4444" }} />}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {boardGame === "go" && (
              <div style={cardStyle}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                  <span style={{ fontSize: 13 }}>{goMsg}</span>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      style={{ ...btnStyle, background: "#16a34a" }}
                      onClick={() => {
                        const bStones = goBoard.filter((x) => x === 1).length + goCaptures.black;
                        const wStones = goBoard.filter((x) => x === 2).length + goCaptures.white + 3.5;
                        const win = bStones > wStones;
                        setGoMsg(win ? `🏆 黑方胜（黑 ${bStones} vs 白 ${wStones}），奖金 +¥280！` : `🤖 白方胜（黑 ${bStones} vs 白 ${wStones}）`);
                        if (win) onBoardGameReward(280, "🏆 围棋数目获胜！奖金 +¥280");
                      }}
                    >
                      🧮 数目结算
                    </button>
                    <button type="button" style={{ ...btnStyle, background: "#475569" }} onClick={() => { setGoBoard(new Array(81).fill(0)); setGoCaptures({ black: 0, white: 0 }); }}>🔄 重开</button>
                  </div>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(9, 34px)", gap: 1, background: "#78350f", padding: 8, width: "fit-content", borderRadius: 8 }}>
                  {goBoard.map((v, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleGoClick(Math.floor(idx / 9), idx % 9)}
                      style={{ width: 34, height: 34, background: "#e6b87d", border: "1px solid #78350f", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", padding: 0 }}
                    >
                      {v !== 0 && <span style={{ width: 26, height: 26, borderRadius: "50%", background: v === 1 ? "#0f172a" : "#f8fafc" }} />}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {boardGame === "xiangqi" && (
              <div style={cardStyle}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                  <span style={{ fontSize: 13 }}>{xqMsg}</span>
                  <button type="button" style={{ ...btnStyle, background: "#475569" }} onClick={() => { setXq(createInitialXiangqi()); setXqSel(null); setXqOver(false); setXqMsg("红方先行，点击棋子走子（含蹩马腿/塞象眼/炮翻山规则）。"); }}>🔄 重开</button>
                </div>
                <div style={{ background: "#92400e", padding: 8, width: "fit-content", borderRadius: 8 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(9, 36px)", gap: 2 }}>
                    {xq.slice(0, 45).map((chp, idx) => {
                      const isRed = chp !== "." && chp === chp.toUpperCase();
                      const legal = xqSel !== null && getXiangqiMoves(xq, xqSel).includes(idx);
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleXqClick(idx)}
                          style={{
                            width: 36, height: 36, borderRadius: chp !== "." ? "50%" : 4,
                            background: xqSel === idx ? "#fde047" : legal ? "#bbf7d0" : "#f5d0a9",
                            color: isRed ? "#dc2626" : "#0f172a",
                            border: chp !== "." ? "2px solid #78350f" : "1px solid rgba(120,53,15,0.45)",
                            fontWeight: 800, fontSize: 16, cursor: "pointer",
                          }}
                        >
                          {xiangqiGlyph(chp)}
                        </button>
                      );
                    })}
                  </div>
                  <div style={{ textAlign: "center", padding: "4px 0", fontSize: 13, fontWeight: 900, letterSpacing: 14, color: "#fef3c7", background: "rgba(120,53,15,0.55)", margin: "3px 0", borderRadius: 4 }}>
                    楚 河　　汉 界
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(9, 36px)", gap: 2 }}>
                    {xq.slice(45).map((chp, i) => {
                      const idx = i + 45;
                      const isRed = chp !== "." && chp === chp.toUpperCase();
                      const legal = xqSel !== null && getXiangqiMoves(xq, xqSel).includes(idx);
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleXqClick(idx)}
                          style={{
                            width: 36, height: 36, borderRadius: chp !== "." ? "50%" : 4,
                            background: xqSel === idx ? "#fde047" : legal ? "#bbf7d0" : "#f5d0a9",
                            color: isRed ? "#dc2626" : "#0f172a",
                            border: chp !== "." ? "2px solid #78350f" : "1px solid rgba(120,53,15,0.45)",
                            fontWeight: 800, fontSize: 16, cursor: "pointer",
                          }}
                        >
                          {xiangqiGlyph(chp)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {boardGame === "chess" && (
              <div style={cardStyle}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                  <span style={{ fontSize: 13 }}>{chMsg}</span>
                  <button type="button" style={{ ...btnStyle, background: "#475569" }} onClick={() => { setCh(createInitialChess()); setChSel(null); setChOver(false); setChMsg("白方先行，点击棋子与 AI 对弈国际象棋。"); }}>🔄 重开</button>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(8, 40px)", width: "fit-content", border: "2px solid #475569", borderRadius: 6, overflow: "hidden" }}>
                  {ch.map((p, idx) => {
                    const r = Math.floor(idx / 8); const c = idx % 8;
                    const dark = (r + c) % 2 === 1;
                    const legal = chSel !== null && getChessMoves(ch, chSel).includes(idx);
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleChClick(idx)}
                        style={{
                          width: 40, height: 40, border: "none", cursor: "pointer", fontSize: 24,
                          background: chSel === idx ? "#facc15" : legal ? "#86efac" : dark ? "#64748b" : "#e2e8f0",
                          color: p === p.toUpperCase() ? "#0f172a" : "#1e1b4b",
                        }}
                      >
                        {chessGlyph(p)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "ai_npc" && (() => {
          const econ = evaluateCityEconomy(regionId, hour, day);
          return (
          <div style={{ display: "grid", gap: 12 }}>
          <div style={cardStyle}>
            <div style={{ fontWeight: 700, marginBottom: 6 }}>🤖 混合智能 NPC 引擎（60 FPS Utility AI + 按需异步 LLM/记忆对话）</div>
            <div style={{ fontSize: 13, color: "#93c5fd", marginBottom: 10 }}>
              附近市民：<b>{npcTarget.name}</b>（{npcTarget.job}）· 当前自主意图：<b>{npcUtil.goal}</b> · 内心独白：「{npcUtil.thought}」
            </div>
            <div style={{ maxHeight: 160, overflowY: "auto", background: "rgba(15,23,42,0.8)", borderRadius: 8, padding: 10, marginBottom: 10, display: "grid", gap: 6 }}>
              {chatLog.length === 0 && <div style={{ fontSize: 12, color: "#94a3b8" }}>试试问 TA 关于麻将、赛马、滑翔、工作或夜生活的话题！</div>}
              {chatLog.map((m, i) => (
                <div key={i} style={{ fontSize: 13 }}><b>{m.who}：</b>{m.text}</div>
              ))}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") void sendNpcChat(); }}
                placeholder="输入你想和附近 NPC 聊的话..."
                style={{ flex: 1, padding: "8px 10px", borderRadius: 8, border: "1px solid #475569", background: "#020617", color: "#fff" }}
              />
              <button type="button" style={btnStyle} disabled={chatBusy} onClick={() => void sendNpcChat()}>
                {chatBusy ? "思考中..." : "发送"}
              </button>
            </div>
          </div>
          <div style={cardStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <div style={{ fontWeight: 700 }}>🏙️ {econ.cityName} · 24h NPC 社会日程与 11 城动态供需经济（M12）</div>
              <span style={{ fontSize: 12, color: "#38bdf8", fontWeight: 700 }}>
                🕒 {econ.phase.label} · 活跃消费市民 {econ.npcShoppersActive} 人
              </span>
            </div>
            <div style={{ fontSize: 12, color: "#cbd5e1", marginBottom: 8 }}>{econ.phase.npcActivity}</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 8, marginBottom: 8 }}>
              {econ.markets.map((m) => {
                const held = tradeCargo[m.category];
                const estProfit = held ? (m.livePrice - held.avgCost) * held.qty : 0;
                return (
                <div key={m.category} style={{ background: "rgba(15,23,42,0.85)", border: "1px solid rgba(148,163,184,0.22)", borderRadius: 8, padding: "8px 10px", fontSize: 12 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700 }}>
                    <span>{m.name}</span>
                    <span style={{ color: m.trend === "up" ? "#f87171" : m.trend === "down" ? "#34d399" : "#e2e8f0" }}>
                      ¥{m.livePrice} {m.trend === "up" ? "▲" : m.trend === "down" ? "▼" : "—"}
                    </span>
                  </div>
                  <div style={{ color: "#94a3b8", marginTop: 3 }}>
                    门店库存 {m.stock}/{m.maxStock} · 系数 {m.priceMultiplier.toFixed(2)}×
                  </div>
                  {held && held.qty > 0 && (
                    <div style={{ color: estProfit >= 0 ? "#4ade80" : "#fca5a5", marginTop: 3, fontWeight: 700 }}>
                      📦 持有 {held.qty} 件（均价 ¥{held.avgCost} · {estProfit >= 0 ? `+¥${estProfit}` : `-¥${Math.abs(estProfit)}`}）
                    </div>
                  )}
                  <div style={{ display: "flex", gap: 5, marginTop: 6 }}>
                    <button
                      type="button"
                      onClick={() => {
                        const res = executeBuyCommodity(tradeCargo, m, 1, money, econ.cityName);
                        setTradeMsg(res.toast);
                        if (res.ok) {
                          setTradeCargo(res.nextCargo);
                          onEconomyTrade?.(res.deltaMoney, res.toast);
                        }
                      }}
                      style={{ flex: 1, padding: "3px 6px", borderRadius: 6, border: "none", background: "#0284c7", color: "#fff", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                    >
                      进货 +1
                    </button>
                    {held && held.qty > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const res = executeSellCommodity(tradeCargo, m, econ.cityName);
                          setTradeMsg(res.toast);
                          if (res.ok) {
                            setTradeCargo(res.nextCargo);
                            onEconomyTrade?.(res.deltaMoney, res.toast);
                          }
                        }}
                        style={{ flex: 1, padding: "3px 6px", borderRadius: 6, border: "none", background: "#059669", color: "#fff", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                      >
                        卖出全部
                      </button>
                    )}
                  </div>
                </div>
                );
              })}
            </div>
            {tradeMsg && <div style={{ fontSize: 12, color: "#86efac", marginBottom: 4, fontWeight: 600 }}>{tradeMsg}</div>}
            <div style={{ fontSize: 12, color: "#fde047", fontWeight: 600 }}>{econ.arbitrageTip}</div>
          </div>
          </div>
          );
        })()}

        {tab === "life_campus" && (() => {
          const dailyYield = computeDailyYield(lifeState);
          const curMoney = Number.isFinite(money) ? money! : 0;
          return (
            <div style={{ display: "grid", gap: 12 }}>
              {lifeMsg && (
                <div style={{ padding: "8px 12px", borderRadius: 10, background: "rgba(16,185,129,0.2)", border: "1px solid rgba(52,211,153,0.45)", fontSize: 13, color: "#a7f3d0", fontWeight: 600 }}>
                  {lifeMsg}
                </div>
              )}

              {/* 1. Regional Bespoke 3D Interiors & Campus + Seamless Sea-Air-Land Shortcuts */}
              <div style={cardStyle}>
                <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 8 }}>🏛️ 地域专属 3D 室内 & 🎓 学校讲堂 & 🛥️ 海陆空无缝联动</div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button type="button" style={{ ...btnStyle, background: "#0f766e" }} onClick={() => { onEnterRegionalInterior?.({ id: "bespoke-hk-bingsutt", name: "香港复古冰室 · 丝袜奶茶茶餐厅", layout: "hkChaChaanTeng" }); onClose(); }}>
                    🧋 进入香港复古冰室
                  </button>
                  <button type="button" style={{ ...btnStyle, background: "#b45309" }} onClick={() => { onEnterRegionalInterior?.({ id: "bespoke-gz-dimsum", name: "广州西关满洲窗早茶楼", layout: "gzDimSumHall" }); onClose(); }}>
                    🥟 进入广州西关早茶楼
                  </button>
                  <button type="button" style={{ ...btnStyle, background: "#991b1b" }} onClick={() => { onEnterRegionalInterior?.({ id: "bespoke-mo-casino", name: "澳门金碧辉煌娱乐场大厅", layout: "macauCasinoHall" }); onClose(); }}>
                    🎰 进入澳门娱乐场大厅
                  </button>
                  <button type="button" style={{ ...btnStyle, background: "#1d4ed8" }} onClick={() => { onEnterRegionalInterior?.({ id: "bespoke-gba-uni", name: "湾区大学阶梯讲堂 & 校园", layout: "universityCampus" }); onClose(); }}>
                    🎓 进入湾区大学阶梯讲堂
                  </button>
                  <button type="button" style={{ ...btnStyle, background: "#0369a1" }} onClick={() => { onYachtToDive?.(); onClose(); }}>
                    🛥️ 游艇抛锚 → 直潜 220m 深海蓝洞
                  </button>
                  <button type="button" style={{ ...btnStyle, background: "#be123c" }} onClick={() => { onRooftopBaseJump?.(); onClose(); }}>
                    🏙️ 摩天楼顶起跳 → 翼装低空飞跃
                  </button>
                  <button type="button" style={{ ...btnStyle, background: "#0d9488" }} onClick={() => { onStartIslandSurvival?.(); onClose(); }}>
                    🏝️ 孤岛荒野求生 (3D)
                  </button>
                  <button type="button" style={{ ...btnStyle, background: "#15803d" }} onClick={() => { onStartForestSurvival?.(); onClose(); }}>
                    🌲 密林荒野求生 (3D)
                  </button>
                </div>
              </div>

              {/* 2. GBA University & School Campus Track */}
              <div style={cardStyle}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
                  <div style={{ fontSize: 15, fontWeight: 800 }}>🎓 湾区大学进修与校园学历（当前：{lifeState.degree} · {lifeState.credits} 学分）</div>
                  <span style={{ fontSize: 12, color: "#93c5fd" }}>40分本科 · 80分硕士 · 120分博士</span>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 8 }}>
                  {GBA_CAMPUS_COURSES.map((c) => {
                    const done = lifeState.completedCourses.includes(c.id);
                    return (
                      <div key={c.id} style={{ background: "rgba(15,23,42,0.7)", borderRadius: 9, padding: 9, border: "1px solid rgba(148,163,184,0.18)" }}>
                        <div style={{ fontSize: 13, fontWeight: 700 }}>{c.school}</div>
                        <div style={{ fontSize: 12, color: "#cbd5e1", margin: "2px 0 6px" }}>{c.title} · +{c.creditsGain}学分 · 薪资+{c.salaryBoostPct}%</div>
                        <button
                          type="button"
                          style={{ ...btnStyle, padding: "5px 10px", fontSize: 12, background: done ? "#334155" : "#2563eb" }}
                          onClick={() => {
                            if (curMoney < c.tuition) { setLifeMsg(`学费不足（需 ¥${c.tuition}）`); return; }
                            setActiveExam({ course: c, qIdx: 0, correct: 0, feedback: `📝 【${c.school} · ${c.title}】随堂结业考核（答对至少 1 题即可获得 +${c.creditsGain} 学分）` });
                          }}
                        >
                          {done ? `📚 重修考核 (-¥${c.tuition})` : `✍️ 上课考核 (-¥${c.tuition})`}
                        </button>
                      </div>
                    );
                  })}
                </div>
                {activeExam && (() => {
                  const qs = getCampusQuizForCourse(activeExam.course.id);
                  const curQ = qs[activeExam.qIdx]!;
                  return (
                    <div style={{ marginTop: 10, padding: 12, borderRadius: 10, background: "rgba(30,58,138,0.65)", border: "1px solid #60a5fa" }}>
                      <div style={{ fontSize: 12, color: "#fde047", marginBottom: 4 }}>{activeExam.feedback}</div>
                      <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>第 {activeExam.qIdx + 1}/{qs.length} 题：{curQ.q}</div>
                      <div style={{ display: "grid", gap: 6 }}>
                        {curQ.options.map((opt, oi) => (
                          <button
                            key={oi}
                            type="button"
                            style={{ ...btnStyle, background: "#1e293b", textAlign: "left", fontSize: 12 }}
                            onClick={() => {
                              const isRight = oi === curQ.answerIdx;
                              const nextCorrect = activeExam.correct + (isRight ? 1 : 0);
                              if (activeExam.qIdx + 1 < qs.length) {
                                setActiveExam({
                                  ...activeExam,
                                  qIdx: activeExam.qIdx + 1,
                                  correct: nextCorrect,
                                  feedback: isRight ? "✅ 回答正确！进入下一题：" : "❌ 回答有误，继续下一题：",
                                });
                              } else {
                                const c = activeExam.course;
                                if (nextCorrect >= 1) {
                                  const bonus = nextCorrect === qs.length ? 2 : 0;
                                  const nextCredits = lifeState.credits + c.creditsGain + bonus;
                                  const doneAlready = lifeState.completedCourses.includes(c.id);
                                  const next: LifeProgressionState = {
                                    ...lifeState,
                                    credits: nextCredits,
                                    degree: computeDegree(nextCredits),
                                    enrolledSchool: c.school,
                                    completedCourses: doneAlready ? lifeState.completedCourses : [...lifeState.completedCourses, c.id],
                                  };
                                  commitLife(next, -c.tuition, `🎓 考核通过（答对 ${nextCorrect}/${qs.length}）！获得 +${c.creditsGain + bonus} 学分（当前学历：${next.degree}）`);
                                } else {
                                  commitLife(lifeState, -Math.round(c.tuition * 0.5), `📉 【${c.title}】考核未及格（0/${qs.length}），扣除一半报名费，复习后再考！`);
                                }
                                setActiveExam(null);
                              }
                            }}
                          >
                            {String.fromCharCode(65 + oi)}. {opt}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* 3. Relationships, Romance & Marriage */}
              <div style={cardStyle}>
                <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 8 }}>💕 湾区社交、恋爱与成家</div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 8 }}>
                  {GBA_COMPANIONS.map((cp) => {
                    const aff = lifeState.affinity[cp.id] ?? 10;
                    const isMarried = lifeState.marriedId === cp.id;
                    const isPartner = lifeState.partnerId === cp.id;
                    const relTag = isMarried ? "💍 已婚伴侣" : isPartner ? "💕 恋爱中" : aff >= 50 ? "🤝 挚友" : "👋 相识";
                    return (
                      <div key={cp.id} style={{ background: "rgba(15,23,42,0.7)", borderRadius: 9, padding: 9, border: isMarried ? "1px solid #f472b6" : "1px solid rgba(148,163,184,0.18)" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, fontSize: 13 }}>
                          <span>{cp.avatar} {cp.name} · {cp.city}</span>
                          <span style={{ color: "#f9a8d4" }}>{relTag} ({aff}/100)</span>
                        </div>
                        <div style={{ fontSize: 11, color: "#94a3b8", margin: "2px 0 6px" }}>{cp.role} · 偏爱：{cp.favoriteSpot}</div>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            style={{ ...btnStyle, padding: "4px 8px", fontSize: 11, background: "#db2777" }}
                            onClick={() => {
                              if (curMoney < 80) { setLifeMsg("约会经费不足（需 ¥80）"); return; }
                              setActiveDate({
                                companion: cp,
                                step: 0,
                                totalDelta: 0,
                                feedback: `💕 你邀请 ${cp.name} 来到【${cp.favoriteSpot}】开始双人约会！`,
                              });
                            }}
                          >
                            ☕ 互动约会 (-¥80)
                          </button>
                          {aff >= 60 && !isPartner && !isMarried && (
                            <button
                              type="button"
                              style={{ ...btnStyle, padding: "4px 8px", fontSize: 11, background: "#e11d48" }}
                              onClick={() => {
                                const next: LifeProgressionState = { ...lifeState, partnerId: cp.id };
                                commitLife(next, 0, `💕 你与 ${cp.name} 正式确立恋爱关系！`);
                              }}
                            >
                              💘 表白恋爱
                            </button>
                          )}
                          {aff >= 90 && isPartner && !isMarried && (
                            <button
                              type="button"
                              style={{ ...btnStyle, padding: "4px 8px", fontSize: 11, background: "#f59e0b" }}
                              onClick={() => {
                                if (curMoney < 500) { setLifeMsg("婚礼筹备金不足（需 ¥500）"); return; }
                                const next: LifeProgressionState = { ...lifeState, marriedId: cp.id };
                                commitLife(next, -500, `💍 恭喜你与 ${cp.name} 在湾区浪漫领证成家！`);
                              }}
                            >
                              💍 求婚领证 (-¥500)
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {activeDate && (() => {
                  const scene = DATE_SCENES[activeDate.step]!;
                  return (
                    <div style={{ marginTop: 10, padding: 12, borderRadius: 10, background: "rgba(131,24,67,0.65)", border: "1px solid #f472b6" }}>
                      <div style={{ fontSize: 12, color: "#fbcfe8", marginBottom: 4 }}>{activeDate.feedback}</div>
                      <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>约会情景 {activeDate.step + 1}/{DATE_SCENES.length}：{scene.prompt}</div>
                      <div style={{ display: "grid", gap: 6 }}>
                        {scene.choices.map((ch, ci) => (
                          <button
                            key={ci}
                            type="button"
                            style={{ ...btnStyle, background: "#1e293b", textAlign: "left", fontSize: 12 }}
                            onClick={() => {
                              const nextDelta = activeDate.totalDelta + ch.affinityDelta;
                              if (activeDate.step + 1 < DATE_SCENES.length) {
                                setActiveDate({
                                  ...activeDate,
                                  step: activeDate.step + 1,
                                  totalDelta: nextDelta,
                                  feedback: ch.feedback,
                                });
                              } else {
                                const cp = activeDate.companion;
                                const curAff = lifeState.affinity[cp.id] ?? 10;
                                const nextAff = Math.max(0, Math.min(100, curAff + nextDelta));
                                const next: LifeProgressionState = {
                                  ...lifeState,
                                  affinity: { ...lifeState.affinity, [cp.id]: nextAff },
                                };
                                commitLife(next, -80, `${ch.feedback} 本次与 ${cp.name} 约会结束，好感变化 ${nextDelta >= 0 ? `+${nextDelta}` : nextDelta}（当前 ${nextAff}/100）`);
                                setActiveDate(null);
                              }
                            }}
                          >
                            {ch.text}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* 4. Startup Businesses, Real-Estate Portfolio & Milestones */}
              <div style={cardStyle}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
                  <div style={{ fontSize: 15, fontWeight: 800 }}>🚀 创业开店 & 🏡 湾区置业（当前日收：¥{dailyYield}/天）</div>
                  {dailyYield > 0 && (
                    <button
                      type="button"
                      style={{ ...btnStyle, background: "#16a34a", padding: "6px 12px" }}
                      onClick={() => {
                        const next: LifeProgressionState = {
                          ...lifeState,
                          totalDividendsEarned: lifeState.totalDividendsEarned + dailyYield,
                        };
                        commitLife(next, dailyYield, `💰 已结算旗下产业当日分红与租金 +¥${dailyYield}！`);
                      }}
                    >
                      💰 结算今日分红/租金 (+¥{dailyYield})
                    </button>
                  )}
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 8 }}>
                  {GBA_VENTURES.map((v) => {
                    const lvl = lifeState.ownedVentures[v.id] ?? 0;
                    const price = Math.round(v.cost * (lvl === 0 ? 1 : 1 + lvl * 0.65));
                    return (
                      <div key={v.id} style={{ background: "rgba(15,23,42,0.7)", borderRadius: 9, padding: 9, border: lvl > 0 ? "1px solid #34d399" : "1px solid rgba(148,163,184,0.18)" }}>
                        <div style={{ fontSize: 13, fontWeight: 700 }}>{v.icon} {v.name} {lvl > 0 ? `(Lv.${lvl})` : ""}</div>
                        <div style={{ fontSize: 11, color: "#cbd5e1", margin: "2px 0 6px" }}>{v.city} · 日产 ¥{v.dailyYield} · {v.kind === "business" ? "实体创业" : "湾区房产"}</div>
                        <button
                          type="button"
                          disabled={lvl >= 3}
                          style={{ ...btnStyle, padding: "4px 10px", fontSize: 12, background: lvl >= 3 ? "#334155" : lvl > 0 ? "#0284c7" : "#059669" }}
                          onClick={() => {
                            if (curMoney < price) { setLifeMsg(`资金不足（需 ¥${price}）`); return; }
                            const next: LifeProgressionState = {
                              ...lifeState,
                              ownedVentures: { ...lifeState.ownedVentures, [v.id]: lvl + 1 },
                            };
                            commitLife(next, -price, `${v.icon} ${lvl === 0 ? "成功购入/创立" : "升级至 Lv." + (lvl + 1)}【${v.name}】！`);
                          }}
                        >
                          {lvl >= 3 ? "🏆 已满级" : lvl > 0 ? `⬆️ 扩建升级 (-¥${price})` : `✍️ 投资购入 (-¥${price})`}
                        </button>
                      </div>
                    );
                  })}
                </div>
                <div style={{ marginTop: 10, display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {GBA_MILESTONES.map((ms) => {
                    const unlocked = lifeState.claimedMilestones.includes(ms.id);
                    return (
                      <span
                        key={ms.id}
                        style={{
                          fontSize: 11,
                          padding: "3px 8px",
                          borderRadius: 999,
                          background: unlocked ? "rgba(16,185,129,0.28)" : "rgba(51,65,85,0.6)",
                          color: unlocked ? "#a7f3d0" : "#94a3b8",
                          border: unlocked ? "1px solid #34d399" : "1px solid rgba(148,163,184,0.2)",
                        }}
                      >
                        {unlocked ? "✅" : "🔒"} {ms.title} (+¥{ms.reward})
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
};
