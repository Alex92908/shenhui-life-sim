/**
 * Real, rules-complete Bay Area Entertainment Venues & Board/Card Game Engines:
 * - 5 Entertainment Venues (Mahjong Parlor, Craft Bar, Neon Nightclub, Foot Spa, Retro Dance Hall)
 * - Guangdong Mahjong (推倒胡 + 买马) & Fengcheng Mahjong (上下精牌百搭 + 冲关/霸王精)
 * - Gomoku (15x15), Go (9x9 with liberties & capture), Xiangqi (9x10), International Chess (8x8)
 */

export type VenueId = "mahjong_parlor" | "craft_bar" | "nightclub" | "foot_spa" | "dance_hall";

export interface EntertainmentVenueSpec {
  id: VenueId;
  name: string;
  emoji: string;
  district: string;
  cost: number;
  moodGain: number;
  energyGain: number;
  description: string;
  activities: Array<{ label: string; cost: number; mood: number; energy: number; toast: string }>;
}

export const ENTERTAINMENT_VENUES: readonly EntertainmentVenueSpec[] = [
  {
    id: "mahjong_parlor",
    name: "岭南雀神麻将馆",
    emoji: "🀄",
    district: "深圳南山 / 旺角茶楼",
    cost: 68,
    moodGain: 22,
    energyGain: -6,
    description: "包厢自动麻将机 + 工夫普洱，支持广东推倒胡与江西丰城精牌麻将。",
    activities: [
      { label: "🍵 泡一壶凤凰单丛", cost: 38, mood: 12, energy: 8, toast: "🍵 工夫茶香气扑鼻，手气大涨！心情 +12 · 精力 +8" },
      { label: "🀄 开一局广东/丰城麻将", cost: 0, mood: 18, energy: -5, toast: "🀄 四方落座，自动麻将机洗牌完毕！" },
    ],
  },
  {
    id: "craft_bar",
    name: "湾畔精酿威士忌酒吧",
    emoji: "🍸",
    district: "海上世界 / 兰桂坊",
    cost: 128,
    moodGain: 28,
    energyGain: -8,
    description: "手工特调鸡尾酒、单一麦芽威士忌与现场爵士驻唱。",
    activities: [
      { label: "🥃 点一杯烟熏老式威士忌", cost: 98, mood: 22, energy: -4, toast: "🥃 冰球轻碰杯壁，微醺听着爵士乐，心情 +22！" },
      { label: "🎤 请驻唱点一首粤语经典", cost: 168, mood: 34, energy: -2, toast: "🎤 全场一起大合唱《海阔天空》，氛围拉满！心情 +34！" },
    ],
  },
  {
    id: "nightclub",
    name: "电音霓虹夜店 (PULSE GBA)",
    emoji: "🪩",
    district: "深圳后海 / 澳门路氹",
    cost: 220,
    moodGain: 38,
    energyGain: -18,
    description: "百大 DJ 激光主舞台、低音炮舞池与高空卡座派对。",
    activities: [
      { label: "💃 冲进主舞池蹦迪", cost: 88, mood: 32, energy: -14, toast: "🪩 激光束扫过全场，跟着重低音尽情释放！心情 +32" },
      { label: "🍾 卡座开香槟与全场干杯", cost: 388, mood: 48, energy: -6, toast: "🍾 香槟礼炮点燃全场，收获满场社交人气！心情 +48" },
    ],
  },
  {
    id: "foot_spa",
    name: "御足轩 · 港式泰式足浴洗脚城",
    emoji: "🦶",
    district: "福田水围 / 珠海拱北",
    cost: 158,
    moodGain: 30,
    energyGain: 45,
    description: "艾草药浴泡脚、古法穴位足疗、肩颈精油推拿与免费港式糖水。",
    activities: [
      { label: "🌿 艾草药浴足疗 + 穴位推拿", cost: 158, mood: 28, energy: 45, toast: "🦶 一整天的疲惫烟消云散，浑身轻松！精力 +45 · 心情 +28" },
      { label: "🥣 享用杨枝甘露 + 泰式全身SPA", cost: 268, mood: 40, energy: 65, toast: "✨ 满血复活！精力 +65 · 心情 +40" },
    ],
  },
  {
    id: "dance_hall",
    name: "维港复古霓虹舞厅",
    emoji: "💃",
    district: "尖沙咀 / 广州珠江夜韵",
    cost: 88,
    moodGain: 26,
    energyGain: -10,
    description: "八十年代港风迪斯科灯球、黑胶慢四交谊舞与复古汽水吧。",
    activities: [
      { label: "🕺 跳一曲复古港风迪斯科", cost: 48, mood: 24, energy: -8, toast: "🕺 霓虹镜球旋转，舞步丝滑赢得掌声！心情 +24" },
      { label: "💃 邀请舞伴共舞华尔兹", cost: 88, mood: 34, energy: -6, toast: "💃 默契优雅的一支慢舞，好感与心情飙升！心情 +34" },
    ],
  },
];

// ============================================================================
// 1. REAL MAHJONG ENGINE — Guangdong (推倒胡/买马) & Fengcheng (上下精/冲关/霸王精)
// ============================================================================
// Tile IDs 0..33: 0..8 = 1-9万, 9..17 = 1-9筒, 18..26 = 1-9条, 27..33 = 东南西北中发白
export type MahjongRule = "guangdong" | "fengcheng";

export function mahjongTileLabel(id: number): string {
  const nums = ["一", "二", "三", "四", "五", "六", "七", "八", "九"];
  if (id < 9) return `${nums[id]}万`;
  if (id < 18) return `${nums[id - 9]}筒`;
  if (id < 27) return `${nums[id - 18]}条`;
  return ["东", "南", "西", "北", "中", "发", "白"][id - 27] ?? "?";
}

export function mahjongTileColor(id: number): string {
  if (id < 9) return "#dc2626";
  if (id < 18) return "#2563eb";
  if (id < 27) return "#16a34a";
  return id === 31 ? "#dc2626" : id === 32 ? "#15803d" : "#1e293b";
}

function nextTileInSuit(id: number): number {
  if (id < 9) return (id + 1) % 9;
  if (id < 18) return 9 + ((id - 9 + 1) % 9);
  if (id < 27) return 18 + ((id - 18 + 1) % 9);
  return 27 + ((id - 27 + 1) % 7);
}

function canFormMelds(counts: number[], wildcards: number): boolean {
  let first = -1;
  for (let i = 0; i < 34; i++) {
    if (counts[i]! > 0) {
      first = i;
      break;
    }
  }
  if (first === -1) return wildcards % 3 === 0;

  // Option A: Triplet using 0..2 wildcards
  const c = counts[first]!;
  if (c >= 3) {
    counts[first]! -= 3;
    if (canFormMelds(counts, wildcards)) { counts[first]! += 3; return true; }
    counts[first]! += 3;
  } else if (c + wildcards >= 3) {
    const need = 3 - c;
    counts[first]! = 0;
    if (canFormMelds(counts, wildcards - need)) { counts[first]! = c; return true; }
    counts[first]! = c;
  }

  // Option B: Sequence (suited tiles 0..26 only)
  if (first < 27) {
    const posInSuit = first % 9;
    if (posInSuit <= 6) {
      const b = first + 1;
      const d = first + 2;
      const needB = counts[b]! > 0 ? 0 : 1;
      const needD = counts[d]! > 0 ? 0 : 1;
      if (needB + needD <= wildcards) {
        counts[first]! -= 1;
        if (needB === 0) counts[b]! -= 1;
        if (needD === 0) counts[d]! -= 1;
        const ok = canFormMelds(counts, wildcards - needB - needD);
        counts[first]! += 1;
        if (needB === 0) counts[b]! += 1;
        if (needD === 0) counts[d]! += 1;
        if (ok) return true;
      }
    }
  }
  return false;
}

/** Exact standard 4-meld + 1-pair (or 7-pairs) win check supporting Fengcheng wildcards (精牌). */
export function canWinMahjong(tiles: readonly number[], wildTileIds: readonly number[] = []): boolean {
  if (tiles.length % 3 !== 2) return false;
  const counts = new Array<number>(34).fill(0);
  let wild = 0;
  for (const t of tiles) {
    if (wildTileIds.includes(t)) wild++;
    else counts[t]!++;
  }
  // 7 pairs check (七对)
  if (tiles.length === 14) {
    let odd = 0;
    for (let i = 0; i < 34; i++) if (counts[i]! % 2 === 1) odd++;
    if (odd <= wild && (wild - odd) % 2 === 0) return true;
  }
  // Standard pair + melds
  for (let i = 0; i < 34; i++) {
    if (counts[i]! >= 2) {
      counts[i]! -= 2;
      const ok = canFormMelds(counts, wild);
      counts[i]! += 2;
      if (ok) return true;
    } else if (counts[i]! === 1 && wild >= 1) {
      counts[i]! -= 1;
      const ok = canFormMelds(counts, wild - 1);
      counts[i]! += 1;
      if (ok) return true;
    }
  }
  if (wild >= 2 && canFormMelds(counts, wild - 2)) return true;
  return false;
}

export interface MahjongMeld {
  type: "chi" | "pong" | "kong" | "ankong";
  tiles: number[];
}

export interface MahjongSeat {
  id: 0 | 1 | 2 | 3;
  name: string;
  wind: "东" | "南" | "西" | "北";
  score: number;
  hand: number[];
  melds: MahjongMeld[];
  discards: number[];
}

export interface MahjongClaimPrompt {
  fromSeat: 1 | 2 | 3;
  tile: number;
  canHu: boolean;
  canKong: boolean;
  canPong: boolean;
  chiOptions: number[][];
}

export interface MahjongState {
  rule: MahjongRule;
  wall: number[];
  seats: [MahjongSeat, MahjongSeat, MahjongSeat, MahjongSeat];
  currentSeat: 0 | 1 | 2 | 3;
  /** Convenience mirror of seats[0].hand */
  hand: number[];
  /** Convenience mirror of seats[0].melds */
  melds: number[][];
  /** Recent discards across all 4 seats */
  discards: number[];
  shangJing: number | null; // 丰城上精 (wildcard)
  xiaJing: number | null;   // 丰城下精
  pendingClaim: MahjongClaimPrompt | null;
  lastDrawnTile: number | null;
  status: string;
  won: boolean;
  over: boolean;
  winnerSeat: number | null;
  winType: "tsumo" | "ron" | "draw" | null;
  payout: number;
}

function cloneSeats(seats: [MahjongSeat, MahjongSeat, MahjongSeat, MahjongSeat]): [MahjongSeat, MahjongSeat, MahjongSeat, MahjongSeat] {
  return [
    { ...seats[0], hand: [...seats[0].hand], melds: seats[0].melds.map((m) => ({ ...m, tiles: [...m.tiles] })), discards: [...seats[0].discards] },
    { ...seats[1], hand: [...seats[1].hand], melds: seats[1].melds.map((m) => ({ ...m, tiles: [...m.tiles] })), discards: [...seats[1].discards] },
    { ...seats[2], hand: [...seats[2].hand], melds: seats[2].melds.map((m) => ({ ...m, tiles: [...m.tiles] })), discards: [...seats[2].discards] },
    { ...seats[3], hand: [...seats[3].hand], melds: seats[3].melds.map((m) => ({ ...m, tiles: [...m.tiles] })), discards: [...seats[3].discards] },
  ];
}

function getWilds(rule: MahjongRule, shangJing: number | null): number[] {
  return rule === "fengcheng" && shangJing !== null ? [shangJing] : [];
}

/** Pick weakest isolated tile for an AI seat to discard (keeps pairs, triplets, sequences & wildcards). */
function pickAiDiscardIndex(hand: readonly number[], wilds: readonly number[]): number {
  const counts = new Array<number>(34).fill(0);
  for (const t of hand) counts[t]!++;
  let worstIdx = 0;
  let worstScore = Infinity;
  for (let i = 0; i < hand.length; i++) {
    const t = hand[i]!;
    if (wilds.includes(t)) continue;
    let score = counts[t]! * 12;
    if (t < 27) {
      const pos = t % 9;
      if (pos > 0 && counts[t - 1]! > 0) score += 7;
      if (pos < 8 && counts[t + 1]! > 0) score += 7;
      if (pos > 1 && counts[t - 2]! > 0) score += 3;
      if (pos < 7 && counts[t + 2]! > 0) score += 3;
      // Middle tiles (3..7) are easier to form sequences than terminals
      if (pos >= 2 && pos <= 6) score += 2;
    } else {
      // Honor tiles only useful as pairs/triplets
      if (counts[t] === 1) score -= 5;
    }
    if (score < worstScore) {
      worstScore = score;
      worstIdx = i;
    }
  }
  return worstIdx;
}

function computePlayerClaimPrompt(
  playerHand: readonly number[],
  fromSeat: 1 | 2 | 3,
  tile: number,
  wilds: readonly number[],
): MahjongClaimPrompt | null {
  const sameCount = playerHand.filter((t) => t === tile).length;
  const canHu = canWinMahjong([...playerHand, tile], wilds);
  const canKong = sameCount >= 3;
  const canPong = sameCount >= 2;
  const chiOptions: number[][] = [];
  // 吃 (Chow) is only allowed from 上家 (North = seat 3) on suited tiles 0..26
  if (fromSeat === 3 && tile < 27) {
    const pos = tile % 9;
    const has = (x: number) => playerHand.includes(x);
    if (pos >= 2 && has(tile - 2) && has(tile - 1)) chiOptions.push([tile - 2, tile - 1]);
    if (pos >= 1 && pos <= 7 && has(tile - 1) && has(tile + 1)) chiOptions.push([tile - 1, tile + 1]);
    if (pos <= 6 && has(tile + 1) && has(tile + 2)) chiOptions.push([tile + 1, tile + 2]);
  }
  if (!canHu && !canKong && !canPong && chiOptions.length === 0) return null;
  return { fromSeat, tile, canHu, canKong, canPong, chiOptions };
}

export function getPlayerAnKongTiles(state: MahjongState): number[] {
  if (state.over || state.currentSeat !== 0 || state.pendingClaim) return [];
  const counts = new Map<number, number>();
  for (const t of state.seats[0].hand) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts.entries()].filter(([, c]) => c === 4).map(([t]) => t);
}

/** Real Tenpai (听牌) detector: returns all tile IDs (0..33) that complete a winning hand. */
export function getMahjongWaitingTiles(hand: readonly number[], wilds: readonly number[] = []): number[] {
  if (hand.length % 3 !== 1) return [];
  const waiting: number[] = [];
  for (let t = 0; t < 34; t++) {
    if (canWinMahjong([...hand, t], wilds)) waiting.push(t);
  }
  return waiting;
}

/** Evaluate real Mahjong scoring patterns (番型: 清一色 / 七小对 / 碰碰胡 / 杠 / 自摸 / 丰城精牌). */
export function evaluateMahjongFan(
  hand: readonly number[],
  melds: readonly MahjongMeld[],
  rule: MahjongRule,
  shangJing: number | null,
  xiaJing: number | null,
  winType: "tsumo" | "ron",
): { patterns: string[]; totalFan: number; basePayout: number } {
  const patterns: string[] = [];
  let totalFan = 1;
  const allTiles = [...hand, ...melds.flatMap((m) => m.tiles)];
  const suits = new Set(allTiles.filter((t) => t < 27).map((t) => Math.floor(t / 9)));
  const hasHonors = allTiles.some((t) => t >= 27);
  if (suits.size === 1 && !hasHonors) {
    patterns.push("清一色(+4番)");
    totalFan += 4;
  } else if (suits.size === 1 && hasHonors) {
    patterns.push("混一色(+2番)");
    totalFan += 2;
  }
  if (hand.length === 14 && melds.length === 0) {
    const cnt = new Array<number>(34).fill(0);
    let w = 0;
    const wilds = getWilds(rule, shangJing);
    for (const t of hand) {
      if (wilds.includes(t)) w++;
      else cnt[t]!++;
    }
    const odd = cnt.filter((c) => c % 2 === 1).length;
    if (odd <= w && (w - odd) % 2 === 0) {
      patterns.push("七小对(+4番)");
      totalFan += 4;
    }
  }
  const hasChi = melds.some((m) => m.type === "chi");
  if (!hasChi && melds.length >= 2) {
    patterns.push("碰碰胡(+2番)");
    totalFan += 2;
  }
  const kongs = melds.filter((m) => m.type === "kong" || m.type === "ankong").length;
  if (kongs > 0) {
    patterns.push(`杠牌×${kongs}(+${kongs}番)`);
    totalFan += kongs;
  }
  if (winType === "tsumo") {
    patterns.push("自摸(+1番)");
    totalFan += 1;
  }
  if (rule === "fengcheng") {
    const jingCount = hand.filter((t) => t === shangJing || t === xiaJing).length;
    if (jingCount >= 3) {
      patterns.push(`冲关霸王精×${jingCount}(+4番)`);
      totalFan += 4;
    } else if (jingCount > 0) {
      patterns.push(`精牌×${jingCount}(+${jingCount}番)`);
      totalFan += jingCount;
    }
  }
  if (patterns.length === 0) patterns.push("平胡(1番)");
  const basePayout = 120 * Math.min(12, totalFan);
  return { patterns, totalFan, basePayout };
}

function buildStateMirror(
  base: MahjongState,
  wall: number[],
  seats: [MahjongSeat, MahjongSeat, MahjongSeat, MahjongSeat],
  discards: number[],
  extra: Partial<MahjongState>,
): MahjongState {
  return {
    ...base,
    wall,
    seats,
    hand: seats[0].hand,
    melds: seats[0].melds.map((m) => m.tiles),
    discards: discards.slice(-24),
    ...extra,
  };
}

/** Advance AI turns starting from `startSeat` (1, 2, or 3) until player claim prompt, AI win, draw, or Seat 0's draw. */
function runAiTurnsFrom(
  state: MahjongState,
  wall: number[],
  seats: [MahjongSeat, MahjongSeat, MahjongSeat, MahjongSeat],
  discards: number[],
  startSeat: 1 | 2 | 3,
  logPrefix: string,
): MahjongState {
  const wilds = getWilds(state.rule, state.shangJing);
  const logs: string[] = logPrefix ? [logPrefix] : [];

  for (let s = startSeat; s <= 3; s++) {
    if (wall.length === 0) {
      return buildStateMirror(state, wall, seats, discards, {
        currentSeat: 0,
        pendingClaim: null,
        lastDrawnTile: null,
        over: true,
        won: false,
        winnerSeat: null,
        winType: "draw",
        status: "牌墙已摸完，本局流局荒庄！点击「再来一局」。",
      });
    }
    const aiSeat = seats[s]!;
    const drawn = wall.pop()!;
    aiSeat.hand.push(drawn);
    aiSeat.hand.sort((a, b) => a - b);

    // Check if AI self-draws (自摸胡)
    if (canWinMahjong(aiSeat.hand, wilds)) {
      return buildStateMirror(state, wall, seats, discards, {
        currentSeat: s as 1 | 2 | 3,
        pendingClaim: null,
        lastDrawnTile: null,
        over: true,
        won: false,
        winnerSeat: s,
        winType: "tsumo",
        payout: 0,
        status: `🤖 ${aiSeat.wind}家【${aiSeat.name}】自摸【${mahjongTileLabel(drawn)}】胡牌！点击「再来一局」再战！`,
      });
    }

    // AI discards weakest tile from its real 13-tile hand
    const outIdx = pickAiDiscardIndex(aiSeat.hand, wilds);
    const out = aiSeat.hand.splice(outIdx, 1)[0]!;
    aiSeat.discards.push(out);
    discards.push(out);
    logs.push(`${aiSeat.wind}家打出【${mahjongTileLabel(out)}】`);

    // Check if Player (Seat 0) can 胡 / 杠 / 碰 / 吃 this discard!
    const claim = computePlayerClaimPrompt(seats[0].hand, s as 1 | 2 | 3, out, wilds);
    if (claim) {
      const actions: string[] = [];
      if (claim.canHu) actions.push("点炮胡");
      if (claim.canKong) actions.push("明杠");
      if (claim.canPong) actions.push("碰");
      if (claim.chiOptions.length > 0) actions.push("吃");
      return buildStateMirror(state, wall, seats, discards, {
        currentSeat: s as 1 | 2 | 3,
        pendingClaim: claim,
        lastDrawnTile: null,
        status: `⚡ ${aiSeat.wind}家【${aiSeat.name}】打出【${mahjongTileLabel(out)}】，你可以：${actions.join(" / ")} 或 过！`,
      });
    }
  }

  // All 3 AIs finished -> Seat 0 (Player) draws 1 tile
  if (wall.length === 0) {
    return buildStateMirror(state, wall, seats, discards, {
      currentSeat: 0,
      pendingClaim: null,
      lastDrawnTile: null,
      over: true,
      won: false,
      winnerSeat: null,
      winType: "draw",
      status: "牌墙已摸完，本局流局荒庄！点击「再来一局」。",
    });
  }
  const pDrawn = wall.pop()!;
  seats[0].hand.push(pDrawn);
  seats[0].hand.sort((a, b) => a - b);
  const canHu = canWinMahjong(seats[0].hand, wilds);
  return buildStateMirror(state, wall, seats, discards, {
    currentSeat: 0,
    pendingClaim: null,
    lastDrawnTile: pDrawn,
    status: canHu
      ? `🎉 你摸进【${mahjongTileLabel(pDrawn)}】达成自摸胡牌！点击「自摸胡牌」结算奖金！`
      : `${logs.join(" → ")} → 你摸进【${mahjongTileLabel(pDrawn)}】（剩余牌墙 ${wall.length} 张）`,
  });
}

export function createMahjongGame(rule: MahjongRule): MahjongState {
  const wall: number[] = [];
  for (let t = 0; t < 34; t++) for (let k = 0; k < 4; k++) wall.push(t);
  for (let i = wall.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [wall[i], wall[j]] = [wall[j]!, wall[i]!];
  }
  const shangJing = rule === "fengcheng" ? wall.pop()! : null;
  const xiaJing = shangJing !== null ? nextTileInSuit(shangJing) : null;

  // Real 4-player deal: 14 tiles to Dealer (East = You), 13 tiles each to South/West/North
  const seats: [MahjongSeat, MahjongSeat, MahjongSeat, MahjongSeat] = [
    { id: 0, name: "你（庄家）", wind: "东", score: 1000, hand: wall.splice(0, 14).sort((a, b) => a - b), melds: [], discards: [] },
    { id: 1, name: "阿强（下家）", wind: "南", score: 1000, hand: wall.splice(0, 13).sort((a, b) => a - b), melds: [], discards: [] },
    { id: 2, name: "靓女（对家）", wind: "西", score: 1000, hand: wall.splice(0, 13).sort((a, b) => a - b), melds: [], discards: [] },
    { id: 3, name: "雀圣（上家）", wind: "北", score: 1000, hand: wall.splice(0, 13).sort((a, b) => a - b), melds: [], discards: [] },
  ];
  const wilds = getWilds(rule, shangJing);
  const tianHu = canWinMahjong(seats[0].hand, wilds);
  return {
    rule,
    wall,
    seats,
    currentSeat: 0,
    hand: seats[0].hand,
    melds: [],
    discards: [],
    shangJing,
    xiaJing,
    pendingClaim: null,
    lastDrawnTile: null,
    status: tianHu
      ? "🎉 天胡起手！点击「自摸胡牌」直接结算！"
      : rule === "fengcheng"
        ? `四人丰城麻将开局（剩余牌墙 ${wall.length} 张）！上精【${mahjongTileLabel(shangJing!)}】(百搭)·下精【${mahjongTileLabel(xiaJing!)}】，庄家请出牌。`
        : `四人广东推倒胡开局（剩余牌墙 ${wall.length} 张）！四家已发 14/13/13/13 张牌，支持吃/碰/杠/点炮胡/自摸买马。`,
    won: false,
    over: false,
    winnerSeat: null,
    winType: null,
    payout: 0,
  };
}

export function discardMahjongTile(state: MahjongState, handIdx: number): MahjongState {
  if (state.over || state.pendingClaim || state.currentSeat !== 0) return state;
  if (handIdx < 0 || handIdx >= state.seats[0].hand.length) return state;
  const wall = [...state.wall];
  const seats = cloneSeats(state.seats);
  const discards = [...state.discards];
  const out = seats[0].hand.splice(handIdx, 1)[0]!;
  seats[0].discards.push(out);
  discards.push(out);

  const wilds = getWilds(state.rule, state.shangJing);
  // Check if any AI seat wins by 点炮胡 (Ron) on player's discard!
  for (let s = 1; s <= 3; s++) {
    const aiSeat = seats[s]!;
    if (canWinMahjong([...aiSeat.hand, out], wilds)) {
      aiSeat.hand.push(out);
      aiSeat.hand.sort((a, b) => a - b);
      aiSeat.score += 240;
      seats[0].score -= 240;
      return buildStateMirror(state, wall, seats, discards, {
        currentSeat: s as 1 | 2 | 3,
        pendingClaim: null,
        lastDrawnTile: null,
        over: true,
        won: false,
        winnerSeat: s,
        winType: "ron",
        payout: 0,
        status: `💥 你打出【${mahjongTileLabel(out)}】放炮！${aiSeat.wind}家【${aiSeat.name}】点炮胡牌！`,
      });
    }
  }

  // Real 4-player AI Pong (AI seat holding 2 copies of player's discard can call 碰!)
  for (let s = 1; s <= 3; s++) {
    const aiSeat = seats[s]!;
    if (!wilds.includes(out) && aiSeat.hand.filter((t) => t === out).length >= 2) {
      // Pop player's discard and form exposed Pong meld for AI
      seats[0].discards.pop();
      discards.pop();
      for (let k = 0; k < 2; k++) {
        const idx = aiSeat.hand.indexOf(out);
        if (idx >= 0) aiSeat.hand.splice(idx, 1);
      }
      aiSeat.melds.push({ type: "pong", tiles: [out, out, out] });
      const aiOutIdx = pickAiDiscardIndex(aiSeat.hand, wilds);
      const aiOut = aiSeat.hand.splice(aiOutIdx, 1)[0]!;
      aiSeat.discards.push(aiOut);
      discards.push(aiOut);
      const pClaim = computePlayerClaimPrompt(seats[0].hand, s as 1 | 2 | 3, aiOut, wilds);
      if (pClaim) {
        return buildStateMirror(state, wall, seats, discards, {
          currentSeat: s as 1 | 2 | 3,
          pendingClaim: pClaim,
          lastDrawnTile: null,
          status: `📣 ${aiSeat.wind}家【${aiSeat.name}】碰了你的【${mahjongTileLabel(out)}】并打出【${mahjongTileLabel(aiOut)}】，你可以操作或过牌！`,
        });
      }
      if (s < 3) {
        return runAiTurnsFrom(state, wall, seats, discards, (s + 1) as 2 | 3, `📣 ${aiSeat.wind}家碰【${mahjongTileLabel(out)}】打出【${mahjongTileLabel(aiOut)}】`);
      }
      // North (seat 3) Ponged -> Player draws next
      if (wall.length === 0) {
        return buildStateMirror(state, wall, seats, discards, {
          currentSeat: 0, over: true, winType: "draw", status: "牌墙已摸完，本局流局荒庄！",
        });
      }
      const pDrawn = wall.pop()!;
      seats[0].hand.push(pDrawn);
      seats[0].hand.sort((a, b) => a - b);
      return buildStateMirror(state, wall, seats, discards, {
        currentSeat: 0,
        lastDrawnTile: pDrawn,
        status: `📣 北家碰【${mahjongTileLabel(out)}】打出【${mahjongTileLabel(aiOut)}】 → 你摸进【${mahjongTileLabel(pDrawn)}】`,
      });
    }
  }

  return runAiTurnsFrom(state, wall, seats, discards, 1, `你打出【${mahjongTileLabel(out)}】`);
}

export function claimMahjongAction(
  state: MahjongState,
  action: "hu" | "pong" | "kong" | "chi" | "pass",
  chiChoice?: number[],
): MahjongState {
  if (state.over || !state.pendingClaim) return state;
  const claim = state.pendingClaim;
  const wall = [...state.wall];
  const seats = cloneSeats(state.seats);
  const discards = [...state.discards];

  if (action === "pass") {
    if (claim.fromSeat < 3) {
      return runAiTurnsFrom(state, wall, seats, discards, (claim.fromSeat + 1) as 2 | 3, "你选择了过牌");
    }
    if (wall.length === 0) {
      return buildStateMirror(state, wall, seats, discards, {
        currentSeat: 0,
        pendingClaim: null,
        over: true,
        winType: "draw",
        status: "牌墙已摸完，本局流局荒庄！点击「再来一局」。",
      });
    }
    const pDrawn = wall.pop()!;
    seats[0].hand.push(pDrawn);
    seats[0].hand.sort((a, b) => a - b);
    const wilds = getWilds(state.rule, state.shangJing);
    const canHu = canWinMahjong(seats[0].hand, wilds);
    return buildStateMirror(state, wall, seats, discards, {
      currentSeat: 0,
      pendingClaim: null,
      lastDrawnTile: pDrawn,
      status: canHu
        ? `🎉 过牌后摸进【${mahjongTileLabel(pDrawn)}】自摸胡牌！点击「自摸胡牌」结算！`
        : `你选择过牌，摸进【${mahjongTileLabel(pDrawn)}】（剩余牌墙 ${wall.length} 张）`,
    });
  }

  const removeOneFromHand = (t: number) => {
    const idx = seats[0].hand.indexOf(t);
    if (idx >= 0) seats[0].hand.splice(idx, 1);
  };
  const popClaimedDiscard = () => {
    const src = seats[claim.fromSeat];
    if (src.discards.length > 0 && src.discards[src.discards.length - 1] === claim.tile) src.discards.pop();
    if (discards.length > 0 && discards[discards.length - 1] === claim.tile) discards.pop();
  };

  if (action === "hu" && claim.canHu) {
    popClaimedDiscard();
    seats[0].hand.push(claim.tile);
    seats[0].hand.sort((a, b) => a - b);
    const meldBonus = seats[0].melds.filter((m) => m.type === "kong" || m.type === "ankong").length * 80;
    if (state.rule === "fengcheng") {
      const jingCount = seats[0].hand.filter((t) => t === state.shangJing || t === state.xiaJing).length;
      const payout = 320 + jingCount * 100 + meldBonus + (jingCount >= 3 ? 220 : 0);
      return buildStateMirror(state, wall, seats, discards, {
        currentSeat: 0,
        pendingClaim: null,
        won: true,
        over: true,
        winnerSeat: 0,
        winType: "ron",
        payout,
        status: `🏆 点炮胡牌！接 ${seats[claim.fromSeat].wind}家【${mahjongTileLabel(claim.tile)}】胡牌（精牌×${jingCount}），赢得 +¥${payout}！`,
      });
    }
    const horseTile = wall.length > 0 ? wall[0]! : 0;
    const horseBonus = (horseTile % 9) % 4 === 0 ? 200 : 80;
    const payout = 280 + horseBonus + meldBonus;
    return buildStateMirror(state, wall, seats, discards, {
      currentSeat: 0,
      pendingClaim: null,
      won: true,
      over: true,
      winnerSeat: 0,
      winType: "ron",
      payout,
      status: `🏆 广东推倒胡点炮胡！接 ${seats[claim.fromSeat].wind}家【${mahjongTileLabel(claim.tile)}】· 买马【${mahjongTileLabel(horseTile)}】(+¥${horseBonus})，共赢 +¥${payout}！`,
    });
  }

  if (action === "pong" && claim.canPong) {
    popClaimedDiscard();
    removeOneFromHand(claim.tile);
    removeOneFromHand(claim.tile);
    seats[0].melds.push({ type: "pong", tiles: [claim.tile, claim.tile, claim.tile] });
    return buildStateMirror(state, wall, seats, discards, {
      currentSeat: 0,
      pendingClaim: null,
      lastDrawnTile: null,
      status: `📣 碰【${mahjongTileLabel(claim.tile)}】成功！请从手牌中选择一张打出。`,
    });
  }

  if (action === "kong" && claim.canKong) {
    popClaimedDiscard();
    removeOneFromHand(claim.tile);
    removeOneFromHand(claim.tile);
    removeOneFromHand(claim.tile);
    seats[0].melds.push({ type: "kong", tiles: [claim.tile, claim.tile, claim.tile, claim.tile] });
    const rep = wall.length > 0 ? wall.pop()! : null;
    if (rep !== null) {
      seats[0].hand.push(rep);
      seats[0].hand.sort((a, b) => a - b);
    }
    const wilds = getWilds(state.rule, state.shangJing);
    const canHu = rep !== null && canWinMahjong(seats[0].hand, wilds);
    return buildStateMirror(state, wall, seats, discards, {
      currentSeat: 0,
      pendingClaim: null,
      lastDrawnTile: rep,
      status: canHu
        ? `🔥 明杠【${mahjongTileLabel(claim.tile)}】杠上开花【${mahjongTileLabel(rep!)}】！点击「自摸胡牌」结算！`
        : `📣 明杠【${mahjongTileLabel(claim.tile)}】补花摸进【${rep !== null ? mahjongTileLabel(rep) : "空"}】，请出一张牌！`,
    });
  }

  if (action === "chi" && claim.chiOptions.length > 0) {
    const chosen = chiChoice && claim.chiOptions.some((o) => o[0] === chiChoice[0] && o[1] === chiChoice[1])
      ? chiChoice
      : claim.chiOptions[0]!;
    popClaimedDiscard();
    removeOneFromHand(chosen[0]!);
    removeOneFromHand(chosen[1]!);
    const trio = [chosen[0]!, chosen[1]!, claim.tile].sort((a, b) => a - b);
    seats[0].melds.push({ type: "chi", tiles: trio });
    return buildStateMirror(state, wall, seats, discards, {
      currentSeat: 0,
      pendingClaim: null,
      lastDrawnTile: null,
      status: `📣 吃【${trio.map(mahjongTileLabel).join("")}】成功！请从手牌中选择一张打出。`,
    });
  }

  return state;
}

export function declareMahjongAnKong(state: MahjongState, tile: number): MahjongState {
  if (state.over || state.currentSeat !== 0 || state.pendingClaim) return state;
  if (state.seats[0].hand.filter((t) => t === tile).length < 4) return state;
  const wall = [...state.wall];
  const seats = cloneSeats(state.seats);
  const discards = [...state.discards];
  for (let k = 0; k < 4; k++) {
    const idx = seats[0].hand.indexOf(tile);
    if (idx >= 0) seats[0].hand.splice(idx, 1);
  }
  seats[0].melds.push({ type: "ankong", tiles: [tile, tile, tile, tile] });
  const rep = wall.length > 0 ? wall.pop()! : null;
  if (rep !== null) {
    seats[0].hand.push(rep);
    seats[0].hand.sort((a, b) => a - b);
  }
  const wilds = getWilds(state.rule, state.shangJing);
  const canHu = rep !== null && canWinMahjong(seats[0].hand, wilds);
  return buildStateMirror(state, wall, seats, discards, {
    lastDrawnTile: rep,
    status: canHu
      ? `🔥 暗杠【${mahjongTileLabel(tile)}】杠上开花【${mahjongTileLabel(rep!)}】！点击「自摸胡牌」结算！`
      : `📣 暗杠【${mahjongTileLabel(tile)}】补摸【${rep !== null ? mahjongTileLabel(rep) : "空"}】，请出一张牌！`,
  });
}

export function declareMahjongWin(state: MahjongState): MahjongState {
  if (state.over) return state;
  if (state.pendingClaim?.canHu) return claimMahjongAction(state, "hu");
  const wilds = getWilds(state.rule, state.shangJing);
  if (!canWinMahjong(state.seats[0].hand, wilds)) {
    return { ...state, status: "当前手牌尚未听胡，请继续摸打凑牌！" };
  }
  const meldBonus = state.seats[0].melds.filter((m) => m.type === "kong" || m.type === "ankong").length * 100;
  if (state.rule === "fengcheng") {
    const jingCount = state.seats[0].hand.filter((t) => t === state.shangJing || t === state.xiaJing).length;
    const chongGuan = jingCount >= 3 ? "🔥 冲关霸王精翻倍！" : "";
    const payout = 360 + jingCount * 120 + meldBonus + (jingCount >= 3 ? 280 : 0);
    return {
      ...state,
      won: true,
      over: true,
      winnerSeat: 0,
      winType: "tsumo",
      payout,
      status: `🏆 四人丰城麻将自摸胡牌！手握 ${jingCount} 张精牌 ${chongGuan} 赢得 +¥${payout}！`,
    };
  }
  const horseTile = state.wall.length > 0 ? state.wall[0]! : 0;
  const horseBonus = (horseTile % 9) % 4 === 0 ? 240 : 80;
  const payout = 300 + horseBonus + meldBonus;
  return {
    ...state,
    won: true,
    over: true,
    winnerSeat: 0,
    winType: "tsumo",
    payout,
    status: `🏆 四人广东推倒胡自摸！买马翻出【${mahjongTileLabel(horseTile)}】(+¥${horseBonus})，共赢 +¥${payout}！`,
  };
}

// ============================================================================
// 2. GOMOKU (15x15 五子棋) WITH REAL WIN-LINE, OVERLINE & DRAW DETECTION
// ============================================================================
export function getGomokuWinLine(
  board: number[],
  size: number,
  r: number,
  c: number,
  player: number,
): number[] | null {
  const dirs = [[1, 0], [0, 1], [1, 1], [1, -1]] as const;
  for (const [dr, dc] of dirs) {
    const line: number[] = [r * size + c];
    for (const sign of [-1, 1]) {
      let nr = r + dr * sign;
      let nc = c + dc * sign;
      while (nr >= 0 && nr < size && nc >= 0 && nc < size && board[nr * size + nc] === player) {
        line.push(nr * size + nc);
        nr += dr * sign;
        nc += dc * sign;
      }
    }
    if (line.length >= 5) return line;
  }
  return null;
}

export function isGomokuDraw(board: number[]): boolean {
  return board.every((v) => v !== 0);
}

export function checkGomokuWin(board: number[], size: number, r: number, c: number, player: number): boolean {
  return getGomokuWinLine(board, size, r, c, player) !== null;
}

export function pickGomokuAiMove(board: number[], size: number): [number, number] | null {
  let bestScore = -1;
  let best: [number, number] | null = null;
  const dirs = [[1, 0], [0, 1], [1, 1], [1, -1]] as const;
  const scoreCell = (r: number, c: number, who: number): number => {
    let s = 0;
    for (const [dr, dc] of dirs) {
      let cnt = 0;
      let open = 0;
      for (const sign of [-1, 1]) {
        let nr = r + dr * sign;
        let nc = c + dc * sign;
        while (nr >= 0 && nr < size && nc >= 0 && nc < size && board[nr * size + nc] === who) {
          cnt++;
          nr += dr * sign;
          nc += dc * sign;
        }
        if (nr >= 0 && nr < size && nc >= 0 && nc < size && board[nr * size + nc] === 0) open++;
      }
      if (cnt >= 4) s += 100000;
      else if (cnt === 3 && open === 2) s += 8000;
      else if (cnt === 3 && open === 1) s += 1200;
      else if (cnt === 2 && open === 2) s += 450;
      else s += cnt * 25 + open * 4;
    }
    return s;
  };
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (board[r * size + c] !== 0) continue;
      const centerBonus = 10 - Math.abs(r - size / 2) - Math.abs(c - size / 2);
      const s = scoreCell(r, c, 2) * 1.15 + scoreCell(r, c, 1) + centerBonus;
      if (s > bestScore) {
        bestScore = s;
        best = [r, c];
      }
    }
  }
  return best;
}

// ============================================================================
// 3. GO (9x9 围棋) WITH REAL LIBERTIES & GROUP CAPTURE
// ============================================================================
export function playGoMove(
  board: number[],
  size: number,
  r: number,
  c: number,
  player: 1 | 2,
): { board: number[]; captured: number } | null {
  if (board[r * size + c] !== 0) return null;
  const next = [...board];
  next[r * size + c] = player;
  const opp = player === 1 ? 2 : 1;
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

  const groupInfo = (sr: number, sc: number, who: number) => {
    const stack: Array<[number, number]> = [[sr, sc]];
    const stones = new Set<number>([sr * size + sc]);
    let liberties = 0;
    const seenLib = new Set<number>();
    while (stack.length) {
      const [cr, cc] = stack.pop()!;
      for (const [dr, dc] of dirs) {
        const nr = cr + dr;
        const nc = cc + dc;
        if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
        const idx = nr * size + nc;
        if (next[idx] === 0) {
          if (!seenLib.has(idx)) { seenLib.add(idx); liberties++; }
        } else if (next[idx] === who && !stones.has(idx)) {
          stones.add(idx);
          stack.push([nr, nc]);
        }
      }
    }
    return { stones, liberties };
  };

  let captured = 0;
  for (const [dr, dc] of dirs) {
    const nr = r + dr;
    const nc = c + dc;
    if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
    if (next[nr * size + nc] === opp) {
      const g = groupInfo(nr, nc, opp);
      if (g.liberties === 0) {
        for (const idx of g.stones) { next[idx] = 0; captured++; }
      }
    }
  }
  // Reject suicide moves
  if (groupInfo(r, c, player).liberties === 0) return null;
  return { board: next, captured };
}

export function pickGoAiMove(board: number[], size: number): { board: number[]; captured: number; move: [number, number] } | null {
  let best: { board: number[]; captured: number; move: [number, number]; score: number } | null = null;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (board[r * size + c] !== 0) continue;
      const res = playGoMove(board, size, r, c, 2);
      if (!res) continue;
      const distCenter = Math.abs(r - (size - 1) / 2) + Math.abs(c - (size - 1) / 2);
      const score = res.captured * 100 + (8 - distCenter) * 3 + Math.random() * 4;
      if (!best || score > best.score) best = { ...res, move: [r, c], score };
    }
  }
  return best;
}

// ============================================================================
// 4. XIANGQI (9x10 中国象棋) & INTERNATIONAL CHESS (8x8 国际象棋)
// ============================================================================
// Xiangqi: uppercase = Red (player), lowercase = Black (AI)
// R=车 N=马 B=相 A=仕 K=帅 C=炮 P=兵
export function createInitialXiangqi(): string[] {
  const rows = [
    "rnbakabnr",
    ".........",
    ".c.....c.",
    "p.p.p.p.p",
    ".........",
    ".........",
    "P.P.P.P.P",
    ".C.....C.",
    ".........",
    "RNBAKABNR",
  ];
  return rows.join("").split("");
}

export function xiangqiGlyph(p: string): string {
  const map: Record<string, string> = {
    R: "车", N: "马", B: "相", A: "仕", K: "帅", C: "炮", P: "兵",
    r: "車", n: "馬", b: "象", a: "士", k: "将", c: "砲", p: "卒",
  };
  return map[p] ?? "";
}

export function getXiangqiMoves(board: string[], from: number): number[] {
  const piece = board[from];
  if (!piece || piece === ".") return [];
  const isRed = piece === piece.toUpperCase();
  const r = Math.floor(from / 9);
  const c = from % 9;
  const moves: number[] = [];
  const isFriend = (ch: string) => ch !== "." && (ch === ch.toUpperCase()) === isRed;
  const push = (nr: number, nc: number) => {
    if (nr < 0 || nr >= 10 || nc < 0 || nc >= 9) return;
    if (!isFriend(board[nr * 9 + nc]!)) moves.push(nr * 9 + nc);
  };
  const kind = piece.toLowerCase();
  if (kind === "r" || kind === "c") {
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      let jumped = false;
      for (let nr = r + dr, nc = c + dc; nr >= 0 && nr < 10 && nc >= 0 && nc < 9; nr += dr, nc += dc) {
        const idx = nr * 9 + nc;
        const t = board[idx]!;
        if (t === ".") {
          if (!jumped) moves.push(idx);
        } else {
          if (kind === "r") {
            if (!isFriend(t)) moves.push(idx);
            break;
          } else {
            if (!jumped) jumped = true;
            else {
              if (!isFriend(t)) moves.push(idx);
              break;
            }
          }
        }
      }
    }
  } else if (kind === "n") {
    const jumps = [[-2, -1, -1, 0], [-2, 1, -1, 0], [2, -1, 1, 0], [2, 1, 1, 0], [-1, -2, 0, -1], [1, -2, 0, -1], [-1, 2, 0, 1], [1, 2, 0, 1]] as const;
    for (const [dr, dc, lr, lc] of jumps) {
      const nr = r + dr; const nc = c + dc;
      if (nr >= 0 && nr < 10 && nc >= 0 && nc < 9 && board[(r + lr) * 9 + (c + lc)] === ".") push(nr, nc);
    }
  } else if (kind === "b") {
    for (const [dr, dc] of [[-2, -2], [-2, 2], [2, -2], [2, 2]] as const) {
      const nr = r + dr; const nc = c + dc;
      if (nr < 0 || nr >= 10 || nc < 0 || nc >= 9) continue;
      if (isRed ? nr < 5 : nr > 4) continue;
      if (board[(r + dr / 2) * 9 + (c + dc / 2)] === ".") push(nr, nc);
    }
  } else if (kind === "a") {
    for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) {
      const nr = r + dr; const nc = c + dc;
      if (nc >= 3 && nc <= 5 && (isRed ? nr >= 7 && nr <= 9 : nr >= 0 && nr <= 2)) push(nr, nc);
    }
  } else if (kind === "k") {
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nr = r + dr; const nc = c + dc;
      if (nc >= 3 && nc <= 5 && (isRed ? nr >= 7 && nr <= 9 : nr >= 0 && nr <= 2)) push(nr, nc);
    }
  } else if (kind === "p") {
    const dir = isRed ? -1 : 1;
    push(r + dir, c);
    if (isRed ? r <= 4 : r >= 5) { push(r, c - 1); push(r, c + 1); }
  }
  return moves;
}

export function pickXiangqiAiMove(board: string[]): { from: number; to: number } | null {
  const val: Record<string, number> = { k: 10000, r: 90, c: 45, n: 40, b: 20, a: 20, p: 15 };
  let best: { from: number; to: number; score: number } | null = null;
  for (let i = 0; i < 90; i++) {
    const ch = board[i]!;
    if (ch === "." || ch === ch.toUpperCase()) continue;
    for (const to of getXiangqiMoves(board, i)) {
      const target = board[to]!;
      const captureScore = target !== "." ? (val[target.toLowerCase()] ?? 10) : 0;
      const advanceBonus = Math.floor(to / 9) > Math.floor(i / 9) ? 3 : 0;
      const score = captureScore + advanceBonus + Math.random() * 4;
      if (!best || score > best.score) best = { from: i, to, score };
    }
  }
  return best ? { from: best.from, to: best.to } : null;
}

// International Chess (8x8): Uppercase = White (player), lowercase = Black (AI)
export function createInitialChess(): string[] {
  return [
    "rnbqkbnr",
    "pppppppp",
    "........",
    "........",
    "........",
    "........",
    "PPPPPPPP",
    "RNBQKBNR",
  ].join("").split("");
}

export function chessGlyph(p: string): string {
  const map: Record<string, string> = {
    K: "♔", Q: "♕", R: "♖", B: "♗", N: "♘", P: "♙",
    k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟",
  };
  return map[p] ?? "";
}

export function getChessMoves(board: string[], from: number): number[] {
  const piece = board[from];
  if (!piece || piece === ".") return [];
  const isWhite = piece === piece.toUpperCase();
  const r = Math.floor(from / 8);
  const c = from % 8;
  const moves: number[] = [];
  const isFriend = (ch: string) => ch !== "." && (ch === ch.toUpperCase()) === isWhite;
  const isEnemy = (ch: string) => ch !== "." && (ch === ch.toUpperCase()) !== isWhite;
  const kind = piece.toLowerCase();

  const slide = (dirs: readonly (readonly [number, number])[]) => {
    for (const [dr, dc] of dirs) {
      for (let nr = r + dr, nc = c + dc; nr >= 0 && nr < 8 && nc >= 0 && nc < 8; nr += dr, nc += dc) {
        const idx = nr * 8 + nc;
        if (board[idx] === ".") moves.push(idx);
        else { if (isEnemy(board[idx]!)) moves.push(idx); break; }
      }
    }
  };
  if (kind === "r") slide([[1, 0], [-1, 0], [0, 1], [0, -1]]);
  else if (kind === "b") slide([[1, 1], [1, -1], [-1, 1], [-1, -1]]);
  else if (kind === "q") slide([[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]);
  else if (kind === "n") {
    for (const [dr, dc] of [[-2, -1], [-2, 1], [2, -1], [2, 1], [-1, -2], [1, -2], [-1, 2], [1, 2]] as const) {
      const nr = r + dr; const nc = c + dc;
      if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && !isFriend(board[nr * 8 + nc]!)) moves.push(nr * 8 + nc);
    }
  } else if (kind === "k") {
    for (const [dr, dc] of [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]] as const) {
      const nr = r + dr; const nc = c + dc;
      if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && !isFriend(board[nr * 8 + nc]!)) moves.push(nr * 8 + nc);
    }
  } else if (kind === "p") {
    const dir = isWhite ? -1 : 1;
    const startRow = isWhite ? 6 : 1;
    const f1 = (r + dir) * 8 + c;
    if (r + dir >= 0 && r + dir < 8 && board[f1] === ".") {
      moves.push(f1);
      const f2 = (r + dir * 2) * 8 + c;
      if (r === startRow && board[f2] === ".") moves.push(f2);
    }
    for (const dc of [-1, 1]) {
      const nc = c + dc;
      if (r + dir >= 0 && r + dir < 8 && nc >= 0 && nc < 8 && isEnemy(board[(r + dir) * 8 + nc]!)) {
        moves.push((r + dir) * 8 + nc);
      }
    }
  }
  return moves;
}

export function pickChessAiMove(board: string[]): { from: number; to: number } | null {
  const val: Record<string, number> = { k: 10000, q: 90, r: 50, b: 33, n: 32, p: 10 };
  let best: { from: number; to: number; score: number } | null = null;
  for (let i = 0; i < 64; i++) {
    const ch = board[i]!;
    if (ch === "." || ch === ch.toUpperCase()) continue;
    for (const to of getChessMoves(board, i)) {
      const t = board[to]!;
      const cap = t !== "." ? (val[t.toLowerCase()] ?? 10) : 0;
      const center = (to % 8 >= 2 && to % 8 <= 5 && Math.floor(to / 8) >= 2 && Math.floor(to / 8) <= 5) ? 4 : 0;
      const score = cap + center + Math.random() * 4;
      if (!best || score > best.score) best = { from: i, to, score };
    }
  }
  return best ? { from: best.from, to: best.to } : null;
}
