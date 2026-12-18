import assert from "node:assert/strict";
import {
  CAMPAIGN_MILESTONES,
  LANDMARK_TRIGGERS,
  computeIncomeBonus,
  isFeatureUnlocked,
  landmarkForMilestone,
  bumpStat,
  classifyCampaignEvent,
  PRESTIGE_PROPERTIES,
  STORY_NPCS,
  computeCampaignDailyRent,
  createDefaultCampaignState,
  evaluateMilestoneReady,
  getCurrentCampaignStage,
} from "../gameplay/bayAreaCampaign";
import {
  canWinMahjong,
  claimMahjongAction,
  createMahjongGame,
  declareMahjongAnKong,
  discardMahjongTile,
  evaluateMahjongFan,
  getGomokuWinLine,
  getMahjongWaitingTiles,
  isGomokuDraw,
} from "../gameplay/boardGamesAndVenues";
import {
  DATE_SCENES,
  evaluateTimingBar,
  generateAssemblyPart,
  generateExpressParcel,
  getCampusQuizForCourse,
  scoreCocktailMix,
  STREAM_QA_EVENTS,
  VENUE_COCKTAIL_RECIPES,
} from "../gameplay/realInteractiveMinigames";
import {
  actHoldemPlayer,
  bidDouDizhuLandlord,
  canBeatDouDizhuCombo,
  classifyDouDizhuCombo,
  createDouDizhuGame,
  createHoldemTable,
  evaluatePokerHand,
  suggestDouDizhuHint,
  type PlayingCard,
} from "../gameplay/viralCardsAndStream";

// 1. Real 4-Player Mahjong tests
{
  const gd = createMahjongGame("guangdong");
  assert.equal(gd.seats.length, 4, "Mahjong must have 4 real seats");
  assert.equal(gd.seats[0].hand.length, 14, "Dealer (East) starts with 14 tiles");
  assert.equal(gd.seats[1].hand.length, 13, "South starts with 13 tiles");
  assert.equal(gd.seats[2].hand.length, 13, "West starts with 13 tiles");
  assert.equal(gd.seats[3].hand.length, 13, "North starts with 13 tiles");
  assert.equal(gd.wall.length, 136 - 53, "Total Guangdong tiles = 136");

  const fc = createMahjongGame("fengcheng");
  assert.notEqual(fc.shangJing, null, "Fengcheng flips shangJing");
  assert.equal(fc.wall.length, 136 - 54, "Total Fengcheng tiles = 136 including shangJing");

  // Discard advances real AI seats and either pauses on player claim or draws for seat 0
  const afterDiscard = discardMahjongTile(gd, 0);
  assert.equal(afterDiscard.seats[0].discards.length, 1, "East discard recorded");
  if (!afterDiscard.over && !afterDiscard.pendingClaim) {
    assert.equal(afterDiscard.seats[0].hand.length, 14, "Player draws back to 14 tiles after 3 AI turns");
    assert.ok(afterDiscard.seats[1].discards.length >= 1, "South AI discarded a real tile");
  }

  // Test Pong claim
  const pongState = {
    ...gd,
    seats: [
      { ...gd.seats[0], hand: [0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], melds: [], discards: [] },
      { ...gd.seats[1], discards: [0] },
      gd.seats[2],
      gd.seats[3],
    ] as typeof gd.seats,
    pendingClaim: { fromSeat: 1 as const, tile: 0, canHu: false, canKong: false, canPong: true, chiOptions: [] },
  };
  const ponged = claimMahjongAction(pongState, "pong");
  assert.equal(ponged.seats[0].melds.length, 1, "Pong adds exposed meld");
  assert.equal(ponged.seats[0].melds[0]!.type, "pong");
  assert.equal(ponged.seats[0].hand.length, 11, "Hand drops by 2 tiles after Pong, awaiting discard");
  assert.equal(ponged.pendingClaim, null);

  // Test AnKong (暗杠)
  const ankongState = {
    ...gd,
    seats: [
      { ...gd.seats[0], hand: [5, 5, 5, 5, 1, 2, 3, 4, 6, 7, 8, 9, 10, 11], melds: [], discards: [] },
      gd.seats[1],
      gd.seats[2],
      gd.seats[3],
    ] as typeof gd.seats,
  };
  const ankonged = declareMahjongAnKong(ankongState, 5);
  assert.equal(ankonged.seats[0].melds[0]!.type, "ankong");
  assert.equal(ankonged.seats[0].hand.length, 11, "AnKong removes 4 tiles and draws 1 replacement");

  // Standard 4-meld + 1-pair win check
  assert.equal(canWinMahjong([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 9, 9, 27, 27]), true);
}

// 2. Real 15x15 Gomoku tests
{
  const board = new Array<number>(15 * 15).fill(0);
  for (let i = 0; i < 4; i++) board[7 * 15 + (3 + i)] = 1;
  assert.equal(getGomokuWinLine(board, 15, 7, 6, 1), null, "4-in-a-row is not a win");
  board[7 * 15 + 7] = 1;
  const line = getGomokuWinLine(board, 15, 7, 7, 1);
  assert.ok(line && line.length === 5, "5-in-a-row returns exact 5 winning indices");

  // Diagonal win
  const diag = new Array<number>(15 * 15).fill(0);
  for (let i = 0; i < 5; i++) diag[(2 + i) * 15 + (2 + i)] = 2;
  assert.equal(getGomokuWinLine(diag, 15, 4, 4, 2)?.length, 5, "Diagonal 5-in-a-row detected");

  // Full board draw
  assert.equal(isGomokuDraw(board), false);
  assert.equal(isGomokuDraw(new Array<number>(225).fill(1)), true);
}

// 3. Real 3-Player 54-Card DouDizhu tests
{
  const ddz = createDouDizhuGame();
  assert.equal(ddz.phase, "bidding");
  assert.equal(ddz.seats[0].hand.length, 17);
  assert.equal(ddz.seats[1].hand.length, 17);
  assert.equal(ddz.seats[2].hand.length, 17);
  assert.equal(ddz.dipai.length, 3);
  const allCards = [...ddz.seats[0].hand, ...ddz.seats[1].hand, ...ddz.seats[2].hand, ...ddz.dipai];
  assert.equal(allCards.length, 54, "Full 54-card deck dealt");
  assert.equal(new Set(allCards.map((c) => `${c.suit}${c.rank}`)).size, 54, "Zero duplicate cards in DouDizhu");

  const asLandlord = bidDouDizhuLandlord(ddz, true);
  assert.equal(asLandlord.seats[0].hand.length, 20, "Landlord receives 3 dipai (20 cards)");
  assert.equal(asLandlord.seats[0].role, "landlord");

  const mk = (suit: PlayingCard["suit"], rank: string, value: number): PlayingCard => ({
    suit, rank, value, bjValue: Math.min(10, value), red: suit === "♥" || suit === "♦",
  });
  const straight = classifyDouDizhuCombo([mk("♠", "3", 3), mk("♥", "4", 4), mk("♣", "5", 5), mk("♦", "6", 6), mk("♠", "7", 7)]);
  const bomb = classifyDouDizhuCombo([mk("♠", "4", 4), mk("♥", "4", 4), mk("♣", "4", 4), mk("♦", "4", 4)]);
  const rocket = classifyDouDizhuCombo([mk("🃏", "小王", 16), mk("🃏", "大王", 17)]);
  assert.equal(straight?.type, "straight");
  assert.equal(bomb?.type, "bomb");
  assert.equal(rocket?.type, "rocket");
  assert.equal(canBeatDouDizhuCombo(bomb!, straight!), true, "Bomb beats Straight");
  assert.equal(canBeatDouDizhuCombo(rocket!, bomb!), true, "Rocket beats Bomb");
}

// 4. Exact 7-Card Texas Hold'em Evaluator tests
{
  const mk = (suit: PlayingCard["suit"], rank: string, value: number): PlayingCard => ({
    suit, rank, value, bjValue: Math.min(10, value), red: suit === "♥" || suit === "♦",
  });
  // Flush in spades + off-suit straight must be Flush, NOT Straight Flush!
  const flushNotSf = evaluatePokerHand([
    mk("♠", "2", 15), mk("♠", "4", 4), mk("♠", "7", 7), mk("♠", "9", 9), mk("♠", "K", 13),
    mk("♥", "5", 5), mk("♣", "6", 6),
  ]);
  assert.equal(flushNotSf.name, "同花", "Non-suited straight + flush must NOT be called Straight Flush");

  // Royal Flush
  const royal = evaluatePokerHand([
    mk("♥", "10", 10), mk("♥", "J", 11), mk("♥", "Q", 12), mk("♥", "K", 13), mk("♥", "A", 14),
    mk("♣", "3", 3), mk("♦", "5", 5),
  ]);
  assert.equal(royal.name, "皇家同花顺");

  // Wheel Straight A-2-3-4-5
  const wheel = evaluatePokerHand([
    mk("♠", "A", 14), mk("♥", "2", 15), mk("♣", "3", 3), mk("♦", "4", 4), mk("♠", "5", 5),
    mk("♣", "9", 9), mk("♦", "K", 13),
  ]);
  assert.equal(wheel.name, "顺子");
  assert.ok(royal.rank > flushNotSf.rank && flushNotSf.rank > wheel.rank);

  // 4-Player Macau Hold'em Table (single 52-card deck, 4 seats, 4 streets)
  const tbl = createHoldemTable(100);
  assert.equal(tbl.seats.length, 4, "Hold'em must have 4 real seats");
  assert.equal(tbl.pot, 400);
  const flop = actHoldemPlayer(tbl, "check");
  assert.equal(flop.stage, "flop");
  assert.equal(flop.board.length, 3);
  const sd = actHoldemPlayer(flop, "allin");
  assert.equal(sd.stage, "showdown");
  assert.equal(sd.board.length, 5);
  const dealtIds = [...sd.board, ...sd.seats.flatMap((s) => s.hole)].map((c) => `${c.suit}${c.rank}`);
  assert.equal(new Set(dealtIds).size, 13, "Zero duplicate cards across 4 seats + 5 board cards");
}

// 5. Mahjong Tenpai & Fan Scoring + DouDizhu Smart Hint
{
  const waits = getMahjongWaitingTiles([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 9, 9, 27]);
  assert.deepEqual(waits, [27], "13-tile hand waiting on 东 pair detects exact Tenpai tile");
  const fan = evaluateMahjongFan([0, 1, 2, 3, 4, 5, 6, 7, 8, 0, 1, 2, 5, 5], [], "guangdong", null, null, "tsumo");
  assert.ok(fan.patterns.some((p) => p.includes("清一色")), "Pure flush detected as 清一色");

  const ddz = bidDouDizhuLandlord(createDouDizhuGame(), true);
  const hint = suggestDouDizhuHint(ddz);
  assert.ok(hint.length >= 1, "Smart hint returns at least 1 valid card index on free lead");
}

// 6. Real Interactive Mini-Games (Mixology, Rhythm/Timing Bar, Sanhe Shifts, Stream QA, Campus Quiz & Dates)
{
  const rec = VENUE_COCKTAIL_RECIPES[0]!;
  assert.equal(scoreCocktailMix(rec, rec.ingredients).exact, true);
  assert.equal(scoreCocktailMix(rec, ["苏打水", "薄荷叶", "青柠汁"]).exact, false);
  assert.equal(evaluateTimingBar(50, 36, 64).grade, "perfect");
  assert.equal(evaluateTimingBar(38, 36, 64).grade, "good");
  assert.equal(evaluateTimingBar(5, 36, 64).grade, "miss");
  assert.ok(generateAssemblyPart(1).label.length > 0);
  assert.ok(["深圳", "广州", "香港", "澳门"].includes(generateExpressParcel(1).dest));
  assert.ok(STREAM_QA_EVENTS.length >= 3);
  assert.equal(getCampusQuizForCourse("cuhk_ai").length, 2);
  assert.equal(DATE_SCENES.length, 2);
}

// 7. Bay Area Campaign, prestige assets & story NPCs
{
  assert.equal(CAMPAIGN_MILESTONES.length, 16);
  assert.equal(STORY_NPCS.length, 5);
  for (const n of STORY_NPCS) assert.equal(n.chapters.length, 3);
  const s = createDefaultCampaignState();
  assert.equal(getCurrentCampaignStage(s).stage, 1);
  assert.equal(evaluateMilestoneReady("earn_first_pot", s, 1499, 0), false);
  assert.equal(evaluateMilestoneReady("earn_first_pot", s, 1500, 0), true);
  assert.equal(evaluateMilestoneReady("campus_degree", s, 0, 1), true);
  s.ownedProperties = ["urban_village_room", "bay_one_penthouse"];
  assert.equal(computeCampaignDailyRent(s), PRESTIGE_PROPERTIES[0]!.dailyRent + PRESTIGE_PROPERTIES[2]!.dailyRent);
  assert.equal(evaluateMilestoneReady("buy_bay_mansion", s, 0, 0), true);
  s.claimedMilestones = CAMPAIGN_MILESTONES.slice(0, 15).map((m) => m.id);
  assert.equal(evaluateMilestoneReady("legend_all", s, 0, 0), true);
  assert.equal(getCurrentCampaignStage(s).stage, 4);

  // auto-tracking via stats
  const t = createDefaultCampaignState();
  assert.equal(evaluateMilestoneReady("gigs_3", t, 0, 0), false);
  const t2 = bumpStat(bumpStat(bumpStat(t, "gigs"), "gigs"), "gigs");
  assert.equal(evaluateMilestoneReady("gigs_3", t2, 0, 0), true);
  assert.deepEqual(classifyCampaignEvent("viral", 120, "🔧 电子厂日结完工"), ["gigs"]);
  assert.deepEqual(classifyCampaignEvent("economy", 500, "净赚 +¥80"), ["trades"]);
  assert.deepEqual(classifyCampaignEvent("economy", 500, "亏损 ¥80"), []);
  assert.equal(evaluateMilestoneReady("love_partner", t, 0, { completedCourses: 0, hasPartner: true, hasBiz: false }), true);
  assert.equal(evaluateMilestoneReady("hidden_all", t, 0, 0), false);

  // outfits, titles, renovation, landmarks & progressive unlock
  const w = createDefaultCampaignState();
  assert.equal(computeIncomeBonus(w, "gig"), 0);
  w.activeTitle = "湾区追梦人";
  w.ownedOutfits = ["street_hoodie"];
  w.equippedOutfit = "street_hoodie";
  assert.ok(Math.abs(computeIncomeBonus(w, "gig") - 0.1) < 1e-9);
  assert.ok(Math.abs(computeIncomeBonus(w, "board") - 0.02) < 1e-9);
  const r = createDefaultCampaignState();
  r.ownedProperties = ["nanshan_river_apt"];
  const baseRent = computeCampaignDailyRent(r);
  r.renovation = { nanshan_river_apt: 2 };
  assert.equal(computeCampaignDailyRent(r), Math.floor(baseRent * 1.5));
  assert.ok(LANDMARK_TRIGGERS.length >= 12);
  assert.ok(STORY_NPCS.every((n) => LANDMARK_TRIGGERS.some((l) => l.storyNpcId === n.id)));
  assert.ok(landmarkForMilestone("gigs_3"));
  const fresh = createDefaultCampaignState();
  for (const gate of ["aviation", "scenic", "hall_life", "hall_racing", "hall_street", "hall_viral"] as const) {
    assert.equal(isFeatureUnlocked(gate, fresh), true, `${gate} is available from a fresh save`);
  }
}

console.log("PASS boardAndCardGames: all board, card & 6 interactive venue/life mini-games");
