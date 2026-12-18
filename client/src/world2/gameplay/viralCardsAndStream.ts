// ============================================================================
// 🃏 国民纸牌与澳门桌游（欢乐斗地主 / 澳门21点 / 德州扑克） + 🎙️ 湾区直播带货PK
// ============================================================================

export interface PlayingCard {
  suit: "♠" | "♥" | "♣" | "♦" | "🃏";
  rank: string;
  value: number; // 3..15 (3..A, 2=15, 小王=16, 大王=17)
  bjValue: number; // Blackjack value
  red: boolean;
}

const SUITS: ReadonlyArray<"♠" | "♥" | "♣" | "♦"> = ["♠", "♥", "♣", "♦"];
const RANKS = [
  { rank: "3", value: 3, bj: 3 },
  { rank: "4", value: 4, bj: 4 },
  { rank: "5", value: 5, bj: 5 },
  { rank: "6", value: 6, bj: 6 },
  { rank: "7", value: 7, bj: 7 },
  { rank: "8", value: 8, bj: 8 },
  { rank: "9", value: 9, bj: 9 },
  { rank: "10", value: 10, bj: 10 },
  { rank: "J", value: 11, bj: 10 },
  { rank: "Q", value: 12, bj: 10 },
  { rank: "K", value: 13, bj: 10 },
  { rank: "A", value: 14, bj: 11 },
  { rank: "2", value: 15, bj: 2 },
] as const;

export function createShuffledDeck(withJokers = false): PlayingCard[] {
  const deck: PlayingCard[] = [];
  for (const s of SUITS) {
    for (const r of RANKS) {
      deck.push({ suit: s, rank: r.rank, value: r.value, bjValue: r.bj, red: s === "♥" || s === "♦" });
    }
  }
  if (withJokers) {
    deck.push({ suit: "🃏", rank: "小王", value: 16, bjValue: 10, red: false });
    deck.push({ suit: "🃏", rank: "大王", value: 17, bjValue: 10, red: true });
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = deck[i]!;
    deck[i] = deck[j]!;
    deck[j] = tmp;
  }
  return deck;
}

export function scoreBlackjackHand(cards: PlayingCard[]): number {
  let total = 0;
  let aces = 0;
  for (const c of cards) {
    total += c.bjValue;
    if (c.rank === "A") aces += 1;
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces -= 1;
  }
  return total;
}

/** Exact 5-of-7 Texas Hold'em hand evaluator (handles Royal/Straight Flush, A-2-3-4-5 wheel, & kickers). */
export function evaluatePokerHand(cards: PlayingCard[]): { rank: number; name: string } {
  if (cards.length === 0) return { rank: 0, name: "无牌" };
  const pokerVal = (c: PlayingCard) => (c.rank === "2" ? 2 : c.value); // 2..14 (A=14)
  const bySuit = new Map<string, number[]>();
  const counts = new Map<number, number>();
  const allVals: number[] = [];
  for (const c of cards) {
    const v = pokerVal(c);
    allVals.push(v);
    counts.set(v, (counts.get(v) ?? 0) + 1);
    const arr = bySuit.get(c.suit) ?? [];
    arr.push(v);
    bySuit.set(c.suit, arr);
  }

  const findStraightHigh = (vals: number[]): number => {
    const uniq = [...new Set(vals)].sort((a, b) => b - a);
    if (uniq.includes(14)) uniq.push(1); // A-2-3-4-5 wheel
    for (let i = 0; i <= uniq.length - 5; i++) {
      if (uniq[i]! - uniq[i + 4]! === 4) return uniq[i]!;
    }
    return 0;
  };

  const packScore = (cat: number, kickers: number[]): number => {
    let s = cat * 1_000_000;
    for (let i = 0; i < Math.min(5, kickers.length); i++) {
      s += (kickers[i] ?? 0) * Math.pow(15, 4 - i);
    }
    return s;
  };

  // Check Flush & Straight Flush within the SAME suit
  let flushVals: number[] | null = null;
  let straightFlushHigh = 0;
  for (const vals of bySuit.values()) {
    if (vals.length >= 5) {
      const sorted = [...vals].sort((a, b) => b - a);
      if (!flushVals || sorted[0]! > flushVals[0]!) flushVals = sorted;
      const sfh = findStraightHigh(vals);
      if (sfh > straightFlushHigh) straightFlushHigh = sfh;
    }
  }
  if (straightFlushHigh > 0) {
    return {
      rank: packScore(8, [straightFlushHigh]),
      name: straightFlushHigh === 14 ? "皇家同花顺" : "同花顺",
    };
  }

  const groups = [...counts.entries()].sort((a, b) => (b[1] - a[1]) || (b[0] - a[0]));
  const top = groups[0]!;
  const second = groups[1];

  if (top[1] === 4) {
    const kicker = groups.filter((g) => g[0] !== top[0]).map((g) => g[0])[0] ?? 0;
    return { rank: packScore(7, [top[0], kicker]), name: "四条（金刚）" };
  }
  if (top[1] === 3 && second && second[1] >= 2) {
    return { rank: packScore(6, [top[0], second[0]]), name: "葫芦" };
  }
  if (flushVals) {
    return { rank: packScore(5, flushVals.slice(0, 5)), name: "同花" };
  }
  const straightHigh = findStraightHigh(allVals);
  if (straightHigh > 0) {
    return { rank: packScore(4, [straightHigh]), name: "顺子" };
  }
  if (top[1] === 3) {
    const kickers = groups.filter((g) => g[0] !== top[0]).map((g) => g[0]).slice(0, 2);
    return { rank: packScore(3, [top[0], ...kickers]), name: "三条" };
  }
  if (top[1] === 2 && second && second[1] === 2) {
    const kicker = groups.filter((g) => g[0] !== top[0] && g[0] !== second[0]).map((g) => g[0])[0] ?? 0;
    return { rank: packScore(2, [top[0], second[0], kicker]), name: "两对" };
  }
  if (top[1] === 2) {
    const kickers = groups.filter((g) => g[0] !== top[0]).map((g) => g[0]).slice(0, 3);
    return { rank: packScore(1, [top[0], ...kickers]), name: "一对" };
  }
  const highs = [...new Set(allVals)].sort((a, b) => b - a).slice(0, 5);
  return { rank: packScore(0, highs), name: "高牌" };
}

// ============================================================================
// 🃏 REAL 3-PLAYER 54-CARD DOUDIZHU ENGINE (欢乐斗地主 · 真实3人54张牌+全牌型)
// ============================================================================

export type DouDizhuComboType =
  | "single"
  | "pair"
  | "triple"
  | "triple_one"
  | "triple_pair"
  | "straight"
  | "double_straight"
  | "airplane"
  | "bomb"
  | "rocket";

export interface DouDizhuCombo {
  type: DouDizhuComboType;
  mainValue: number;
  length: number; // total cards
  label: string;
  cards: PlayingCard[];
}

export interface DouDizhuSeat {
  id: 0 | 1 | 2;
  name: string;
  role: "landlord" | "peasant";
  hand: PlayingCard[];
  lastPlay: DouDizhuCombo | null;
  passed: boolean;
}

export interface DouDizhuState {
  phase: "bidding" | "playing" | "finished";
  seats: [DouDizhuSeat, DouDizhuSeat, DouDizhuSeat];
  dipai: PlayingCard[];
  landlordSeat: 0 | 1 | 2 | null;
  currentSeat: 0 | 1 | 2;
  tableCombo: DouDizhuCombo | null;
  tableOwner: 0 | 1 | 2 | null;
  multiplier: number;
  winnerSeat: 0 | 1 | 2 | null;
  playerWon: boolean;
  payout: number;
  log: string;
}

export function classifyDouDizhuCombo(cards: PlayingCard[]): DouDizhuCombo | null {
  const n = cards.length;
  if (n === 0) return null;
  const sorted = [...cards].sort((a, b) => a.value - b.value);
  const counts = new Map<number, number>();
  for (const c of sorted) counts.set(c.value, (counts.get(c.value) ?? 0) + 1);
  const entries = [...counts.entries()].sort((a, b) => (b[1] - a[1]) || (a[0] - b[0]));

  if (n === 1) return { type: "single", mainValue: sorted[0]!.value, length: 1, label: `单张 ${sorted[0]!.rank}`, cards: sorted };
  if (n === 2) {
    if (sorted[0]!.value === 16 && sorted[1]!.value === 17) {
      return { type: "rocket", mainValue: 17, length: 2, label: "🚀 王炸！", cards: sorted };
    }
    if (entries.length === 1) {
      return { type: "pair", mainValue: sorted[0]!.value, length: 2, label: `对子 ${sorted[0]!.rank}${sorted[0]!.rank}`, cards: sorted };
    }
    return null;
  }
  if (n === 3 && entries.length === 1) {
    return { type: "triple", mainValue: sorted[0]!.value, length: 3, label: `三张 ${sorted[0]!.rank}`, cards: sorted };
  }
  if (n === 4) {
    if (entries.length === 1) {
      return { type: "bomb", mainValue: sorted[0]!.value, length: 4, label: `💣 炸弹 ${sorted[0]!.rank}`, cards: sorted };
    }
    if (entries.length === 2 && entries[0]![1] === 3) {
      return { type: "triple_one", mainValue: entries[0]![0], length: 4, label: "三带一", cards: sorted };
    }
    return null;
  }
  if (n === 5 && entries.length === 2 && entries[0]![1] === 3 && entries[1]![1] === 2) {
    return { type: "triple_pair", mainValue: entries[0]![0], length: 5, label: "三带二", cards: sorted };
  }
  // Straight (>=5 consecutive singles, max A=14, no 2 or jokers)
  if (n >= 5 && entries.every(([, c]) => c === 1)) {
    const vals = entries.map(([v]) => v).sort((a, b) => a - b);
    if (vals[vals.length - 1]! <= 14 && vals[vals.length - 1]! - vals[0]! === n - 1) {
      return { type: "straight", mainValue: vals[vals.length - 1]!, length: n, label: `${n}连顺子`, cards: sorted };
    }
  }
  // Double straight (>=3 consecutive pairs, max A=14)
  if (n >= 6 && n % 2 === 0 && entries.every(([, c]) => c === 2)) {
    const vals = entries.map(([v]) => v).sort((a, b) => a - b);
    if (vals[vals.length - 1]! <= 14 && vals[vals.length - 1]! - vals[0]! === vals.length - 1) {
      return { type: "double_straight", mainValue: vals[vals.length - 1]!, length: n, label: `${vals.length}连对`, cards: sorted };
    }
  }
  // Airplane (>=2 consecutive triples, max A=14)
  if (n >= 6 && n % 3 === 0 && entries.every(([, c]) => c === 3)) {
    const vals = entries.map(([v]) => v).sort((a, b) => a - b);
    if (vals[vals.length - 1]! <= 14 && vals[vals.length - 1]! - vals[0]! === vals.length - 1) {
      return { type: "airplane", mainValue: vals[vals.length - 1]!, length: n, label: "✈️ 飞机", cards: sorted };
    }
  }
  return null;
}

export function canBeatDouDizhuCombo(play: DouDizhuCombo, table: DouDizhuCombo | null): boolean {
  if (!table) return true;
  if (play.type === "rocket") return true;
  if (table.type === "rocket") return false;
  if (play.type === "bomb" && table.type !== "bomb") return true;
  if (play.type === table.type && play.length === table.length && play.mainValue > table.mainValue) return true;
  return false;
}

function findAiDouDizhuMove(hand: PlayingCard[], table: DouDizhuCombo | null): DouDizhuCombo | null {
  const byVal = new Map<number, PlayingCard[]>();
  for (const c of hand) {
    const arr = byVal.get(c.value) ?? [];
    arr.push(c);
    byVal.set(c.value, arr);
  }
  const vals = [...byVal.keys()].sort((a, b) => a - b);

  // Free lead: prefer pair or triple_one or lowest single
  if (!table) {
    for (const v of vals) {
      const grp = byVal.get(v)!;
      if (grp.length === 3) {
        const kicker = vals.find((kv) => kv !== v && (byVal.get(kv)?.length ?? 0) === 1);
        if (kicker !== undefined) return classifyDouDizhuCombo([...grp, byVal.get(kicker)![0]!]);
        return classifyDouDizhuCombo(grp);
      }
    }
    for (const v of vals) {
      const grp = byVal.get(v)!;
      if (grp.length === 2) return classifyDouDizhuCombo(grp);
    }
    return hand.length > 0 ? classifyDouDizhuCombo([hand[0]!]) : null;
  }

  // Try matching combo type with smallest higher value
  if (table.type === "single") {
    for (const v of vals) {
      if (v > table.mainValue) return classifyDouDizhuCombo([byVal.get(v)![0]!]);
    }
  } else if (table.type === "pair") {
    for (const v of vals) {
      const grp = byVal.get(v)!;
      if (v > table.mainValue && grp.length >= 2) return classifyDouDizhuCombo(grp.slice(0, 2));
    }
  } else if (table.type === "triple") {
    for (const v of vals) {
      const grp = byVal.get(v)!;
      if (v > table.mainValue && grp.length >= 3) return classifyDouDizhuCombo(grp.slice(0, 3));
    }
  } else if (table.type === "triple_one") {
    for (const v of vals) {
      const grp = byVal.get(v)!;
      if (v > table.mainValue && grp.length >= 3) {
        const kicker = vals.find((kv) => kv !== v);
        if (kicker !== undefined) return classifyDouDizhuCombo([...grp.slice(0, 3), byVal.get(kicker)![0]!]);
      }
    }
  } else if (table.type === "triple_pair") {
    for (const v of vals) {
      const grp = byVal.get(v)!;
      if (v > table.mainValue && grp.length >= 3) {
        const pairV = vals.find((kv) => kv !== v && (byVal.get(kv)?.length ?? 0) >= 2);
        if (pairV !== undefined) return classifyDouDizhuCombo([...grp.slice(0, 3), ...byVal.get(pairV)!.slice(0, 2)]);
      }
    }
  } else if (table.type === "straight") {
    const startMin = table.mainValue - table.length + 2;
    for (let s = startMin; s + table.length - 1 <= 14; s++) {
      const picks: PlayingCard[] = [];
      let ok = true;
      for (let v = s; v < s + table.length; v++) {
        const g = byVal.get(v);
        if (!g || g.length === 0) { ok = false; break; }
        picks.push(g[0]!);
      }
      if (ok) return classifyDouDizhuCombo(picks);
    }
  }

  // Consider Bomb or Rocket if opponent has <= 6 cards or beating high card
  if (table.type !== "rocket") {
    for (const v of vals) {
      const grp = byVal.get(v)!;
      if (grp.length === 4 && (table.type !== "bomb" || v > table.mainValue)) {
        return classifyDouDizhuCombo(grp);
      }
    }
    if (byVal.has(16) && byVal.has(17)) {
      return classifyDouDizhuCombo([byVal.get(16)![0]!, byVal.get(17)![0]!]);
    }
  }
  return null;
}

function removeCardsFromHand(hand: PlayingCard[], played: PlayingCard[]): PlayingCard[] {
  const next = [...hand];
  for (const p of played) {
    const idx = next.findIndex((c) => c.suit === p.suit && c.rank === p.rank && c.value === p.value);
    if (idx >= 0) next.splice(idx, 1);
  }
  return next;
}

function runDouDizhuAiUntilPlayer(state: DouDizhuState): DouDizhuState {
  let cur = state;
  const logs: string[] = cur.log ? [cur.log] : [];
  let safety = 0;
  while (cur.phase === "playing" && cur.currentSeat !== 0 && safety++ < 8) {
    const sIdx = cur.currentSeat;
    const seats = cur.seats.map((s) => ({ ...s, hand: [...s.hand] })) as [DouDizhuSeat, DouDizhuSeat, DouDizhuSeat];
    const seat = seats[sIdx]!;
    const activeTable = cur.tableOwner === sIdx ? null : cur.tableCombo;
    if (activeTable === null) {
      for (const s of seats) { s.passed = false; s.lastPlay = null; }
    }
    const move = findAiDouDizhuMove(seat.hand, activeTable);
    if (move && canBeatDouDizhuCombo(move, activeTable)) {
      seat.hand = removeCardsFromHand(seat.hand, move.cards);
      seat.lastPlay = move;
      seat.passed = false;
      const mult = move.type === "bomb" || move.type === "rocket" ? cur.multiplier * 2 : cur.multiplier;
      logs.push(`${seat.name}打出【${move.label}】`);
      if (seat.hand.length === 0) {
        const playerWon = seat.role === seats[0].role;
        const payout = playerWon ? 240 * mult : 0;
        return {
          ...cur,
          phase: "finished",
          seats,
          tableCombo: move,
          tableOwner: sIdx,
          multiplier: mult,
          winnerSeat: sIdx,
          playerWon,
          payout,
          log: playerWon
            ? `🏆 农民队友 ${seat.name} 率先出完！合作大胜 +¥${payout}（${mult}倍）！`
            : `🤖 ${seat.role === "landlord" ? "地主" : "农民"} ${seat.name} 出完手牌获胜，点击重新发牌再战！`,
        };
      }
      cur = {
        ...cur,
        seats,
        tableCombo: move,
        tableOwner: sIdx,
        multiplier: mult,
        currentSeat: ((sIdx + 1) % 3) as 0 | 1 | 2,
      };
    } else {
      seat.passed = true;
      seat.lastPlay = null;
      logs.push(`${seat.name}要不起`);
      const nextSeat = ((sIdx + 1) % 3) as 0 | 1 | 2;
      const clearTable = cur.tableOwner === nextSeat;
      cur = {
        ...cur,
        seats,
        tableCombo: clearTable ? null : cur.tableCombo,
        tableOwner: clearTable ? null : cur.tableOwner,
        currentSeat: nextSeat,
      };
    }
  }
  return { ...cur, log: logs.slice(-3).join(" → ") };
}

export function createDouDizhuGame(): DouDizhuState {
  const deck = createShuffledDeck(true); // full 54 cards
  const sortHand = (h: PlayingCard[]) => [...h].sort((a, b) => a.value - b.value);
  const seats: [DouDizhuSeat, DouDizhuSeat, DouDizhuSeat] = [
    { id: 0, name: "你", role: "peasant", hand: sortHand(deck.slice(0, 17)), lastPlay: null, passed: false },
    { id: 1, name: "阿杰（下家）", role: "peasant", hand: sortHand(deck.slice(17, 34)), lastPlay: null, passed: false },
    { id: 2, name: "晓琳（上家）", role: "peasant", hand: sortHand(deck.slice(34, 51)), lastPlay: null, passed: false },
  ];
  const dipai = deck.slice(51, 54);
  return {
    phase: "bidding",
    seats,
    dipai,
    landlordSeat: null,
    currentSeat: 0,
    tableCombo: null,
    tableOwner: null,
    multiplier: 1,
    winnerSeat: null,
    playerWon: false,
    payout: 0,
    log: "🃏 54张标准三人斗地主发牌完毕（每人17张 + 3张底牌）！请选择「叫地主」或「不叫」。",
  };
}

export function bidDouDizhuLandlord(state: DouDizhuState, callLandlord: boolean): DouDizhuState {
  if (state.phase !== "bidding") return state;
  const seats = state.seats.map((s) => ({ ...s, hand: [...s.hand] })) as [DouDizhuSeat, DouDizhuSeat, DouDizhuSeat];
  const landlordSeat: 0 | 1 | 2 = callLandlord ? 0 : 1;
  seats[landlordSeat].role = "landlord";
  seats[landlordSeat].hand = [...seats[landlordSeat].hand, ...state.dipai].sort((a, b) => a.value - b.value);
  const next: DouDizhuState = {
    ...state,
    phase: "playing",
    seats,
    landlordSeat,
    currentSeat: landlordSeat,
    multiplier: callLandlord ? 2 : 1,
    log: callLandlord
      ? `👑 你成为地主！收下3张底牌（共20张），请选牌自由先手出牌！`
      : `🤝 阿杰成为地主（20张），你与晓琳结成农民同盟！`,
  };
  return landlordSeat === 0 ? next : runDouDizhuAiUntilPlayer(next);
}

export function playDouDizhuCards(state: DouDizhuState, selectedIndices: number[]): DouDizhuState {
  if (state.phase !== "playing" || state.currentSeat !== 0) return state;
  const selected = selectedIndices
    .filter((i) => i >= 0 && i < state.seats[0].hand.length)
    .map((i) => state.seats[0].hand[i]!);
  const combo = classifyDouDizhuCombo(selected);
  if (!combo) {
    return { ...state, log: "❌ 所选牌不构成合法牌型（支持单张/对子/三带一/三带二/顺子/连对/飞机/炸弹/王炸）！" };
  }
  const activeTable = state.tableOwner === 0 ? null : state.tableCombo;
  if (!canBeatDouDizhuCombo(combo, activeTable)) {
    return { ...state, log: `❌ 【${combo.label}】压不住桌面的【${activeTable?.label ?? ""}】！` };
  }
  const seats = state.seats.map((s) => ({ ...s, hand: [...s.hand] })) as [DouDizhuSeat, DouDizhuSeat, DouDizhuSeat];
  if (activeTable === null) {
    for (const s of seats) { s.passed = false; s.lastPlay = null; }
  }
  seats[0].hand = removeCardsFromHand(seats[0].hand, combo.cards);
  seats[0].lastPlay = combo;
  seats[0].passed = false;
  const mult = combo.type === "bomb" || combo.type === "rocket" ? state.multiplier * 2 : state.multiplier;

  if (seats[0].hand.length === 0) {
    const payout = (seats[0].role === "landlord" ? 320 : 240) * mult;
    return {
      ...state,
      phase: "finished",
      seats,
      tableCombo: combo,
      tableOwner: 0,
      multiplier: mult,
      winnerSeat: 0,
      playerWon: true,
      payout,
      log: `🏆 牌局大胜！你以【${combo.label}】率先出完手牌，赢得 +¥${payout}（${mult}倍）！`,
    };
  }
  return runDouDizhuAiUntilPlayer({
    ...state,
    seats,
    tableCombo: combo,
    tableOwner: 0,
    multiplier: mult,
    currentSeat: 1,
    log: `你打出【${combo.label}】`,
  });
}

export function passDouDizhuTurn(state: DouDizhuState): DouDizhuState {
  if (state.phase !== "playing" || state.currentSeat !== 0) return state;
  if (!state.tableCombo || state.tableOwner === 0) {
    return { ...state, log: "当前由你自由先手，不能过牌，请出牌！" };
  }
  const seats = state.seats.map((s) => ({ ...s, hand: [...s.hand] })) as [DouDizhuSeat, DouDizhuSeat, DouDizhuSeat];
  seats[0].passed = true;
  seats[0].lastPlay = null;
  const clearTable = state.tableOwner === 1;
  return runDouDizhuAiUntilPlayer({
    ...state,
    seats,
    tableCombo: clearTable ? null : state.tableCombo,
    tableOwner: clearTable ? null : state.tableOwner,
    currentSeat: 1,
    log: "你选择要不起",
  });
}

/** Smart Hint for 3-player DouDizhu: returns indices in player's hand for a legal beating move. */
export function suggestDouDizhuHint(state: DouDizhuState): number[] {
  if (state.phase !== "playing" || state.currentSeat !== 0) return [];
  const activeTable = state.tableOwner === 0 ? null : state.tableCombo;
  const move = findAiDouDizhuMove(state.seats[0].hand, activeTable);
  if (!move) return [];
  const used = new Set<number>();
  const indices: number[] = [];
  for (const card of move.cards) {
    const idx = state.seats[0].hand.findIndex(
      (c, i) => !used.has(i) && c.suit === card.suit && c.rank === card.rank && c.value === card.value,
    );
    if (idx >= 0) {
      used.add(idx);
      indices.push(idx);
    }
  }
  return indices;
}

// ============================================================================
// ♦️ REAL 4-PLAYER MACAU TEXAS HOLD'EM TABLE ENGINE (单副52张牌 · 4人牌桌 · 四街下注)
// ============================================================================

export type HoldemStage = "idle" | "preflop" | "flop" | "turn" | "river" | "showdown";

export interface HoldemSeat {
  id: 0 | 1 | 2 | 3;
  name: string;
  positionLabel: "BTN 庄" | "SB 小盲" | "BB 大盲" | "UTG 枪口";
  hole: PlayingCard[];
  chips: number;
  betThisHand: number;
  folded: boolean;
  lastAction: string;
  handName?: string;
}

export interface HoldemTableState {
  stage: HoldemStage;
  deck: PlayingCard[];
  board: PlayingCard[];
  seats: [HoldemSeat, HoldemSeat, HoldemSeat, HoldemSeat];
  pot: number;
  winnerIds: number[];
  playerWon: boolean;
  payout: number;
  log: string;
}

export function createHoldemTable(ante = 100): HoldemTableState {
  const deck = createShuffledDeck(false); // Single persistent 52-card deck
  const deal2 = () => [deck.pop()!, deck.pop()!];
  const seats: [HoldemSeat, HoldemSeat, HoldemSeat, HoldemSeat] = [
    { id: 0, name: "你", positionLabel: "BTN 庄", hole: deal2(), chips: 2000 - ante, betThisHand: ante, folded: false, lastAction: `跟注 ¥${ante}` },
    { id: 1, name: "澳门牌王", positionLabel: "SB 小盲", hole: deal2(), chips: 2000 - ante, betThisHand: ante, folded: false, lastAction: `小盲补齐 ¥${ante}` },
    { id: 2, name: "港岛大亨", positionLabel: "BB 大盲", hole: deal2(), chips: 2000 - ante, betThisHand: ante, folded: false, lastAction: `大盲 ¥${ante}` },
    { id: 3, name: "南山极客", positionLabel: "UTG 枪口", hole: deal2(), chips: 2000 - ante, betThisHand: ante, folded: false, lastAction: `跟注 ¥${ante}` },
  ];
  return {
    stage: "preflop",
    deck,
    board: [],
    seats,
    pot: ante * 4,
    winnerIds: [],
    playerWon: false,
    payout: 0,
    log: `♦️ 四人澳门德州扑克开局（单副52张牌 · 底池 ¥${ante * 4}）！请选择过牌、加注、全押或弃牌。`,
  };
}

export function actHoldemPlayer(
  state: HoldemTableState,
  action: "check" | "raise" | "allin" | "fold",
  raiseAmount = 100,
): HoldemTableState {
  if (state.stage === "idle" || state.stage === "showdown") return state;
  const deck = [...state.deck];
  const board = [...state.board];
  const seats = state.seats.map((s) => ({ ...s, hole: [...s.hole] })) as [HoldemSeat, HoldemSeat, HoldemSeat, HoldemSeat];
  let pot = state.pot;

  if (action === "fold") {
    seats[0].folded = true;
    seats[0].lastAction = "弃牌";
    return {
      ...state,
      stage: "showdown",
      seats,
      winnerIds: [1],
      playerWon: false,
      payout: 0,
      log: "你选择弃牌（Fold），本手底池归对手所有。点击「新开一手」继续！",
    };
  }

  const playerAdd = action === "allin" ? Math.min(300, seats[0].chips) : action === "raise" ? Math.min(raiseAmount, seats[0].chips) : 0;
  seats[0].chips -= playerAdd;
  seats[0].betThisHand += playerAdd;
  seats[0].lastAction = action === "allin" ? `全押 +¥${playerAdd}` : playerAdd > 0 ? `加注 +¥${playerAdd}` : "过牌";
  pot += playerAdd;

  // Simulate the 3 AI seats reacting to the street & bet size
  for (let i = 1; i <= 3; i++) {
    const ai = seats[i]!;
    if (ai.folded) continue;
    const evalNow = evaluatePokerHand([...ai.hole, ...board]);
    const highHole = Math.max(ai.hole[0]!.rank === "2" ? 2 : ai.hole[0]!.value, ai.hole[1]!.rank === "2" ? 2 : ai.hole[1]!.value);
    const isPairHole = ai.hole[0]!.value === ai.hole[1]!.value;
    const strength = evalNow.rank >= 1_000_000 ? 0.85 : isPairHole ? 0.72 : highHole >= 12 ? 0.58 : 0.34;
    if (playerAdd >= 200 && strength < 0.45 && seats.filter((s) => !s.folded).length > 2) {
      ai.folded = true;
      ai.lastAction = "弃牌";
    } else {
      const callAmt = Math.min(playerAdd, ai.chips);
      ai.chips -= callAmt;
      ai.betThisHand += callAmt;
      pot += callAmt;
      ai.lastAction = callAmt > 0 ? `跟注 +¥${callAmt}` : "过牌";
    }
  }

  // If all 3 AIs folded, player wins pot immediately!
  const remaining = seats.filter((s) => !s.folded);
  if (remaining.length === 1 && remaining[0]!.id === 0) {
    return {
      ...state,
      stage: "showdown",
      deck,
      board,
      seats,
      pot,
      winnerIds: [0],
      playerWon: true,
      payout: pot,
      log: `🏆 全场弃牌！你直接收下底池 +¥${pot}！`,
    };
  }

  // Advance street or resolve multi-way showdown
  const doShowdown = (): HoldemTableState => {
    while (board.length < 5 && deck.length > 0) board.push(deck.pop()!);
    let bestRank = -1;
    let winners: number[] = [];
    for (const s of seats) {
      if (s.folded) continue;
      const ev = evaluatePokerHand([...s.hole, ...board]);
      s.handName = ev.name;
      if (ev.rank > bestRank) {
        bestRank = ev.rank;
        winners = [s.id];
      } else if (ev.rank === bestRank) {
        winners.push(s.id);
      }
    }
    const playerWon = winners.includes(0);
    const payout = playerWon ? Math.round(pot / winners.length) : 0;
    const winNames = winners.map((id) => `${seats[id]!.name}【${seats[id]!.handName}】`).join(" & ");
    return {
      ...state,
      stage: "showdown",
      deck,
      board,
      seats,
      pot,
      winnerIds: winners,
      playerWon,
      payout,
      log: playerWon
        ? `🏆 四人摊牌大胜！你的【${seats[0].handName}】夺得底池 +¥${payout}！`
        : `摊牌结算：${winNames} 获胜（你的牌型：【${seats[0].handName}】），下局再战！`,
    };
  };

  if (action === "allin" || state.stage === "river") return doShowdown();

  let nextStage: HoldemStage = state.stage;
  if (state.stage === "preflop") {
    board.push(deck.pop()!, deck.pop()!, deck.pop()!);
    nextStage = "flop";
  } else if (state.stage === "flop") {
    board.push(deck.pop()!);
    nextStage = "turn";
  } else if (state.stage === "turn") {
    board.push(deck.pop()!);
    nextStage = "river";
  }
  const stageLabel = nextStage === "flop" ? "翻牌圈 (Flop)" : nextStage === "turn" ? "转牌圈 (Turn)" : "河牌圈 (River)";
  return {
    ...state,
    stage: nextStage,
    deck,
    board,
    seats,
    pot,
    log: `${stageLabel}开牌！当前底池 ¥${pot}（场上 ${remaining.length} 人未弃牌）。`,
  };
}

// ---------------------------------------------------------------------------
// 🎙️ 湾区实时直播带货 & 连麦 PK 引擎
// ---------------------------------------------------------------------------

export interface StreamProduct {
  id: string;
  name: string;
  origin: string;
  unitPrice: number;
  commissionPct: number;
  icon: string;
}

export const GBA_STREAM_PRODUCTS: readonly StreamProduct[] = [
  { id: "hqb_pods", name: "华强北降噪 AI 蓝牙耳机", origin: "深圳 · 华强北", unitPrice: 129, commissionPct: 22, icon: "🎧" },
  { id: "shunde_milk", name: "顺德非遗双皮奶礼盒", origin: "佛山 · 顺德", unitPrice: 68, commissionPct: 28, icon: "🍮" },
  { id: "hk_beauty", name: "香港免税海蓝精华套装", origin: "香港 · 尖沙咀", unitPrice: 460, commissionPct: 18, icon: "💄" },
  { id: "xh_chenpi", name: "江门新会十年老陈皮", origin: "江门 · 新会", unitPrice: 288, commissionPct: 25, icon: "🍊" },
];

export const STREAM_DANMAKU_POOL: readonly string[] = [
  "🔥 榜一大哥：主播太实在了，直接拍三单！",
  "💬 南山打工人：刚下班进来蹲个华强北福利价！",
  "❤️ 佛山吃货：顺德双皮奶绝了，快上链接！",
  "🚀 港岛白领：这波 PK 必须把对面主播打服！",
  "👏 龙华老哥：321 上链接，手慢无啊！",
  "💎 深圳湾小仙女：关注了！主播讲解超专业～",
];
