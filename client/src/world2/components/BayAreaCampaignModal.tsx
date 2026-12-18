import { useEffect, useMemo, useState } from "react";
import {
  CAMPAIGN_MILESTONES,
  PRESTIGE_PROPERTIES,
  PRESTIGE_VEHICLES,
  STORY_NPCS,
  computeCampaignDailyRent,
  evaluateMilestoneReady,
  campaignProgress,
  getCurrentCampaignStage,
  landmarkForMilestone,
  OUTFITS,
  TITLE_PERKS,
  renovationRentMultiplier,
  type OutfitSpec,
  HIDDEN_ACHIEVEMENTS,
  isHiddenUnlocked,
  type CampaignLifeSnapshot,
  type BayAreaCampaignState,
  type CampaignMilestoneSpec,
  type PrestigePropertySpec,
  type PrestigeVehicleSpec,
} from "../gameplay/bayAreaCampaign";
import { playChipClink, playWinFanfare } from "../audio/gameFeelAudio";

interface BayAreaCampaignModalProps {
  open: boolean;
  initialNpcId?: string | null;
  onGoNpc?: (npcId: string) => void;
  onEnterProperty?: (spec: PrestigePropertySpec) => void;
  onBuyOutfit?: (spec: OutfitSpec) => void;
  onEquipOutfit?: (spec: OutfitSpec | null) => void;
  initialTab?: "milestones" | "assets" | "story";
  onGoLandmark?: (milestoneId: string) => void;
  onUnlockAll?: () => void;
  onClose: () => void;
  state: BayAreaCampaignState;
  money: number;
  life: CampaignLifeSnapshot;
  onClaimMilestone: (milestone: CampaignMilestoneSpec) => void;
  onBuyVehicle: (spec: PrestigeVehicleSpec) => void;
  onSummonVehicle: (spec: PrestigeVehicleSpec) => void;
  onBuyProperty: (spec: PrestigePropertySpec) => void;
  onCollectDailyRent: (amount: number) => void;
  onAdvanceStoryNpc: (
    npcId: string,
    npcName: string,
    choiceText: string,
    reply: string,
    rewardYuan: number,
    affinityGain: number,
  ) => void;
  onOpenActivitiesHub?: () => void;
}

type CampaignTab = "milestones" | "assets" | "story";

const STAGE_META: Record<1 | 2 | 3 | 4, { badge: string; accent: string }> = {
  1: { badge: "阶段一 · 落脚湾区", accent: "from-emerald-500/25 to-teal-500/10 border-emerald-400/35 text-emerald-200" },
  2: { badge: "阶段二 · 站稳脚跟", accent: "from-sky-500/25 to-blue-500/10 border-sky-400/35 text-sky-200" },
  3: { badge: "阶段三 · 财富自由", accent: "from-amber-500/25 to-orange-500/10 border-amber-400/35 text-amber-200" },
  4: { badge: "阶段四 · 湾区传奇", accent: "from-fuchsia-500/25 to-purple-500/10 border-fuchsia-400/35 text-fuchsia-200" },
};

export function BayAreaCampaignModal({
  open,
  initialNpcId,
  onGoNpc,
  onEnterProperty,
  onBuyOutfit,
  onEquipOutfit,
  initialTab,
  onGoLandmark,
  onUnlockAll,
  onClose,
  state,
  money,
  life,
  onClaimMilestone,
  onBuyVehicle,
  onSummonVehicle,
  onBuyProperty,
  onCollectDailyRent,
  onAdvanceStoryNpc,
  onOpenActivitiesHub,
}: BayAreaCampaignModalProps) {
  const [tab, setTab] = useState<CampaignTab>(initialTab ?? "milestones");
  useEffect(() => {
    if (open && initialTab) setTab(initialTab);
  }, [open, initialTab]);
  const [selectedNpcId, setSelectedNpcId] = useState<string>(STORY_NPCS[0]!.id);
  useEffect(() => {
    if (open && initialNpcId) setSelectedNpcId(initialNpcId);
  }, [open, initialNpcId]);
  const [lastStoryReply, setLastStoryReply] = useState<{ npcName: string; reply: string; rewardYuan: number } | null>(null);

  const stageInfo = useMemo(() => getCurrentCampaignStage(state), [state]);
  const dailyRent = useMemo(() => computeCampaignDailyRent(state), [state]);
  const claimableCount = useMemo(
    () =>
      CAMPAIGN_MILESTONES.filter(
        (m) =>
          !state.claimedMilestones.includes(m.id) &&
          evaluateMilestoneReady(m.id, state, money, life),
      ).length,
    [state, money, life],
  );

  if (!open) return null;

  const selectedNpc = STORY_NPCS.find((n) => n.id === selectedNpcId) ?? STORY_NPCS[0]!;
  const npcDoneChapters = state.storyProgress[selectedNpc.id] ?? 0;
  const npcAffinity = state.storyAffinity[selectedNpc.id] ?? 0;
  const currentChapter = npcDoneChapters < 3 ? selectedNpc.chapters[npcDoneChapters] : null;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/75 backdrop-blur-md p-3 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl border border-amber-400/30 bg-gradient-to-b from-slate-900/98 to-slate-950/98 text-slate-100 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-white/10 bg-gradient-to-r from-amber-500/15 via-slate-900/80 to-indigo-500/15">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xl">🏆</span>
              <h2 className="text-lg font-bold tracking-wide text-amber-200">
                《大湾区逆袭人生》主线与传奇资产
              </h2>
              <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-400/20 border border-amber-300/40 text-amber-200">
                {state.activeTitle}
              </span>
            </div>
            <p className="text-xs text-slate-300 mt-1">
              当前阶段：<span className="text-emerald-300 font-semibold">第 {stageInfo.stage}/4 阶段 · {stageInfo.stageTitle}</span>
              {" · "}进度 <span className="text-amber-300 font-semibold">{stageInfo.doneCount}/{stageInfo.totalCount}</span>
              {" · "}现金 <span className="text-emerald-300 font-bold">¥{Math.floor(money).toLocaleString()}</span>
              {dailyRent > 0 && (
                <>
                  {" · "}房产日租 <span className="text-sky-300 font-semibold">+¥{dailyRent.toLocaleString()}/次</span>
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium text-slate-200 transition"
          >
            ✕ 关闭
          </button>
        </div>

        {/* 3-Tab Switcher */}
        <div className="flex items-center gap-2 px-5 pt-3 pb-2 border-b border-white/10 bg-slate-900/60">
          <button
            type="button"
            onClick={() => setTab("milestones")}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 ${
              tab === "milestones"
                ? "bg-amber-400 text-slate-950 shadow-md"
                : "bg-white/5 text-slate-300 hover:bg-white/10"
            }`}
          >
            <span>🎯 4阶段逆袭主线</span>
            {claimableCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-500 text-white">
                可领 {claimableCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setTab("assets")}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
              tab === "assets"
                ? "bg-emerald-400 text-slate-950 shadow-md"
                : "bg-white/5 text-slate-300 hover:bg-white/10"
            }`}
          >
            🏎️ 豪车游艇与豪宅 ({state.ownedVehicles.length + state.ownedProperties.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("story")}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
              tab === "story"
                ? "bg-sky-400 text-slate-950 shadow-md"
                : "bg-white/5 text-slate-300 hover:bg-white/10"
            }`}
          >
            💬 5位剧情人物支线
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {tab === "milestones" && (
            <>
              {/* Progress Bar */}
              <div className="rounded-xl border border-white/10 bg-white/5 p-3.5">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-slate-300">大湾区传奇逆袭总进度</span>
                  <span className="text-amber-300 font-bold">
                    {Math.round((stageInfo.doneCount / stageInfo.totalCount) * 100)}% ({stageInfo.doneCount}/{stageInfo.totalCount})
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-amber-400 to-fuchsia-400 transition-all duration-300"
                    style={{ width: `${Math.round((stageInfo.doneCount / stageInfo.totalCount) * 100)}%` }}
                  />
                </div>
              </div>

              {([1, 2, 3, 4] as const).map((stageNum) => {
                const items = CAMPAIGN_MILESTONES.filter((m) => m.stage === stageNum);
                const meta = STAGE_META[stageNum];
                return (
                  <div key={stageNum} className="space-y-2.5">
                    <div className={`inline-flex items-center px-3 py-1 rounded-lg border text-xs font-bold bg-gradient-to-r ${meta.accent}`}>
                      {meta.badge}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {items.map((m) => {
                        const claimed = state.claimedMilestones.includes(m.id);
                        const ready = !claimed && evaluateMilestoneReady(m.id, state, money, life);
                        return (
                          <div
                            key={m.id}
                            className={`rounded-xl border p-3.5 flex flex-col justify-between gap-3 transition ${
                              claimed
                                ? "border-emerald-400/35 bg-emerald-500/10"
                                : ready
                                  ? "border-amber-400/70 bg-amber-500/15 shadow-lg shadow-amber-500/10"
                                  : "border-white/10 bg-white/[0.03]"
                            }`}
                          >
                            <div>
                              <div className="flex items-start justify-between gap-2">
                                <h4 className="text-sm font-bold text-white">{m.title}</h4>
                                <span className="shrink-0 text-[11px] font-semibold text-amber-300">
                                  +¥{m.rewardYuan.toLocaleString()}
                                </span>
                              </div>
                              <p className="text-xs text-slate-300 mt-1 leading-relaxed">{m.desc}</p>
                              {(() => {
                                const pr = !claimed ? campaignProgress(m.id, state, money, life) : null;
                                return pr ? (
                                  <p className="text-[11px] text-sky-300 mt-1">进度 {pr[0].toLocaleString()}/{pr[1].toLocaleString()}</p>
                                ) : null;
                              })()}
                              {m.titleReward && (
                                <p className="text-[11px] text-fuchsia-300 mt-1">
                                  🏅 称号奖励：{m.titleReward}
                                </p>
                              )}
                            </div>

                            {claimed ? (
                              <div className="text-xs font-semibold text-emerald-300">✅ 已达成并领取</div>
                            ) : ready ? (
                              <button
                                type="button"
                                onClick={() => {
                                  playWinFanfare();
                                  onClaimMilestone(m);
                                }}
                                className="w-full py-2 rounded-lg bg-gradient-to-r from-amber-400 to-orange-400 hover:from-amber-300 hover:to-orange-300 text-slate-950 text-xs font-bold transition shadow"
                              >
                                🎁 立即领取奖励 +¥{m.rewardYuan.toLocaleString()}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  if (onGoLandmark && landmarkForMilestone(m.id)) {
                                    onClose();
                                    onGoLandmark(m.id);
                                    return;
                                  }
                                  if (m.id.includes("story")) setTab("story");
                                  else if (m.id.includes("buy_")) setTab("assets");
                                  else if (onOpenActivitiesHub) {
                                    onClose();
                                    onOpenActivitiesHub();
                                  }
                                }}
                                className="w-full py-1.5 rounded-lg bg-white/8 hover:bg-white/15 text-slate-300 text-[11px] font-medium transition"
                              >
                                👉 {landmarkForMilestone(m.id) ? `📍 前往${landmarkForMilestone(m.id)!.name} · ` : ""}{m.actionHint}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              <div className="space-y-2">
                <div className="inline-flex items-center px-3 py-1 rounded-lg border border-fuchsia-400/35 text-xs font-bold text-fuchsia-200 bg-fuchsia-500/10">
                  🔍 全城隐藏成就
                </div>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
                  {HIDDEN_ACHIEVEMENTS.map((h) => {
                    const on = isHiddenUnlocked(h, state);
                    return (
                      <div key={h.id} className={`rounded-xl border p-2.5 text-center ${on ? "border-fuchsia-400/50 bg-fuchsia-500/15" : "border-white/10 bg-white/[0.03]"}`}>
                        <div className="text-xl">{on ? h.icon : "❓"}</div>
                        <div className="text-xs font-bold text-white mt-1">{on ? h.title : "???"}</div>
                        <div className="text-[10px] text-slate-400 mt-0.5">{on ? "已解锁" : h.hint}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
              {onUnlockAll && (state.stats.unlock_all ?? 0) < 1 && (
                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={onUnlockAll}
                    className="px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 text-[11px] text-slate-300"
                  >
                    🔓 我是老玩家，一键解锁全部玩法
                  </button>
                </div>
              )}
            </>
          )}

          {tab === "assets" && (
            <div className="space-y-6">
              {/* Daily Rent Banner */}
              <div className="rounded-xl border border-emerald-400/35 bg-gradient-to-r from-emerald-500/15 to-teal-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-emerald-200">
                    🏦 湾区房产收租中心
                  </div>
                  <div className="text-xs text-slate-300 mt-0.5">
                    已购房产 {state.ownedProperties.length}/{PRESTIGE_PROPERTIES.length} 套 · 当前可领日租收益：
                    <span className="text-amber-300 font-bold"> ¥{dailyRent.toLocaleString()}</span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={dailyRent <= 0}
                  onClick={() => {
                    if (dailyRent <= 0) return;
                    playChipClink();
                    onCollectDailyRent(dailyRent);
                  }}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
                    dailyRent > 0
                      ? "bg-emerald-400 hover:bg-emerald-300 text-slate-950 shadow"
                      : "bg-white/10 text-slate-500 cursor-not-allowed"
                  }`}
                >
                  {dailyRent > 0 ? `💰 立即收租 +¥${dailyRent.toLocaleString()}` : "购置房产后即可收租"}
                </button>
              </div>

              {/* Prestige Vehicles */}
              <div>
                <h3 className="text-sm font-bold text-amber-200 mb-2.5">
                  🏎️ 豪车、游艇与私人直升机（购入后随时一键召唤驾驶）
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {PRESTIGE_VEHICLES.map((v) => {
                    const owned = state.ownedVehicles.includes(v.id);
                    const canAfford = money >= v.price;
                    return (
                      <div
                        key={v.id}
                        className={`rounded-xl border p-3.5 flex flex-col justify-between gap-3 ${
                          owned ? "border-emerald-400/40 bg-emerald-500/10" : "border-white/10 bg-white/[0.03]"
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between">
                            <span className="text-2xl">{v.icon}</span>
                            <span className="text-xs font-bold text-amber-300">
                              {owned ? "✅ 已入库" : `¥${v.price.toLocaleString()}`}
                            </span>
                          </div>
                          <div className="text-sm font-bold text-white mt-1.5">{v.name}</div>
                          <div className="text-xs text-slate-300 mt-1">{v.perk}</div>
                        </div>
                        {owned ? (
                          <button
                            type="button"
                            onClick={() => {
                              playChipClink();
                              onSummonVehicle(v);
                            }}
                            className="w-full py-2 rounded-lg bg-sky-400 hover:bg-sky-300 text-slate-950 text-xs font-bold transition"
                          >
                            🔑 立即召唤驾驶
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={!canAfford}
                            onClick={() => {
                              playWinFanfare();
                              onBuyVehicle(v);
                            }}
                            className={`w-full py-2 rounded-lg text-xs font-bold transition ${
                              canAfford
                                ? "bg-amber-400 hover:bg-amber-300 text-slate-950"
                                : "bg-white/10 text-slate-400 cursor-not-allowed"
                            }`}
                          >
                            {canAfford ? `💳 购入座驾 ¥${v.price.toLocaleString()}` : `现金不足（需 ¥${v.price.toLocaleString()}）`}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Prestige Properties */}
              <div>
                <h3 className="text-sm font-bold text-sky-200 mb-2.5">
                  🏰 大湾区置业阶梯（城中村单间 → 南山江景公寓 → 深圳湾顶层豪宅）
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {PRESTIGE_PROPERTIES.map((p) => {
                    const owned = state.ownedProperties.includes(p.id);
                    const canAfford = money >= p.price;
                    return (
                      <div
                        key={p.id}
                        className={`rounded-xl border p-3.5 flex flex-col justify-between gap-3 ${
                          owned ? "border-emerald-400/40 bg-emerald-500/10" : "border-white/10 bg-white/[0.03]"
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between">
                            <span className="text-2xl">{p.icon}</span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white/10 text-slate-200">
                              {p.tierLabel}
                            </span>
                          </div>
                          <div className="text-sm font-bold text-white mt-1.5">{p.name}</div>
                          <div className="text-xs text-slate-400 mt-0.5">{p.city}</div>
                          <div className="text-xs text-emerald-300 font-semibold mt-1.5">
                            被动日租：+¥{p.dailyRent.toLocaleString()} / 次
                          </div>
                        </div>
                        {owned ? (
                          <div className="space-y-2">
                            <div className="w-full py-1.5 text-center rounded-lg bg-emerald-500/20 border border-emerald-400/30 text-emerald-200 text-xs font-bold">
                              🏠 已拥有 · 装修 Lv{state.renovation[p.id] ?? 0}/3 · 日租 ×{renovationRentMultiplier(state.renovation[p.id] ?? 0).toFixed(2)}
                            </div>
                            {onEnterProperty && (
                              <button
                                type="button"
                                onClick={() => onEnterProperty(p)}
                                className="w-full py-2 rounded-lg bg-sky-400 hover:bg-sky-300 text-slate-950 text-xs font-bold transition"
                              >
                                🚪 进入并装修（摆家具升级装修等级）
                              </button>
                            )}
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={!canAfford}
                            onClick={() => {
                              playWinFanfare();
                              onBuyProperty(p);
                            }}
                            className={`w-full py-2 rounded-lg text-xs font-bold transition ${
                              canAfford
                                ? "bg-amber-400 hover:bg-amber-300 text-slate-950"
                                : "bg-white/10 text-slate-400 cursor-not-allowed"
                            }`}
                          >
                            {canAfford ? `🏠 购入产权 ¥${p.price.toLocaleString()}` : `现金不足（需 ¥${p.price.toLocaleString()}）`}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
              {/* Outfit wardrobe */}
              <div>
                <h3 className="text-sm font-bold text-fuchsia-200 mb-1">
                  👗 潮牌衣橱（穿上即换外观，并获得收入加成）
                </h3>
                <p className="text-[11px] text-slate-400 mb-2.5">
                  当前称号「{state.activeTitle}」{TITLE_PERKS[state.activeTitle] ? `：${TITLE_PERKS[state.activeTitle]!.label}` : "：暂无加成"}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {OUTFITS.map((o) => {
                    const owned = state.ownedOutfits.includes(o.id);
                    const equipped = state.equippedOutfit === o.id;
                    const canAfford = money >= o.price;
                    return (
                      <div key={o.id} className={`rounded-xl border p-3 flex flex-col justify-between gap-2 ${equipped ? "border-fuchsia-400/60 bg-fuchsia-500/15" : "border-white/10 bg-white/[0.03]"}`}>
                        <div>
                          <div className="text-2xl">{o.icon}</div>
                          <div className="text-sm font-bold text-white mt-1">{o.name}</div>
                          <div className="text-[11px] text-emerald-300 mt-0.5">{o.perk}</div>
                        </div>
                        {owned ? (
                          <button
                            type="button"
                            onClick={() => onEquipOutfit?.(equipped ? null : o)}
                            className={`w-full py-1.5 rounded-lg text-xs font-bold ${equipped ? "bg-white/15 text-slate-200" : "bg-fuchsia-400 text-slate-950"}`}
                          >
                            {equipped ? "✅ 穿着中（点击脱下）" : "👔 穿上"}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={!canAfford}
                            onClick={() => onBuyOutfit?.(o)}
                            className={`w-full py-1.5 rounded-lg text-xs font-bold ${canAfford ? "bg-amber-400 text-slate-950" : "bg-white/10 text-slate-400 cursor-not-allowed"}`}
                          >
                            {canAfford ? `💳 购入 ¥${o.price.toLocaleString()}` : `现金不足 ¥${o.price.toLocaleString()}`}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {tab === "story" && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              {/* Left NPC Roster */}
              <div className="md:col-span-5 space-y-2">
                {STORY_NPCS.map((npc) => {
                  const prog = state.storyProgress[npc.id] ?? 0;
                  const aff = state.storyAffinity[npc.id] ?? 0;
                  const active = npc.id === selectedNpc.id;
                  return (
                    <button
                      key={npc.id}
                      type="button"
                      onClick={() => {
                        setSelectedNpcId(npc.id);
                        setLastStoryReply(null);
                      }}
                      className={`w-full text-left rounded-xl border p-3 transition flex items-center justify-between gap-2 ${
                        active
                          ? "border-sky-400/60 bg-sky-500/15"
                          : "border-white/10 bg-white/[0.03] hover:bg-white/[0.07]"
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="text-2xl">{npc.avatar}</span>
                        <div>
                          <div className="text-sm font-bold text-white">{npc.name}</div>
                          <div className="text-[11px] text-slate-400">{npc.role} · {npc.city}</div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs font-bold text-amber-300">{prog}/3 章</div>
                        <div className="text-[11px] text-rose-300">❤️ {aff}</div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Right Interactive Chapter Panel */}
              <div className="md:col-span-7 rounded-xl border border-white/10 bg-slate-900/80 p-4 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center justify-between border-b border-white/10 pb-3">
                    <div className="flex items-center gap-3">
                      <span className="text-3xl">{selectedNpc.avatar}</span>
                      <div>
                        <div className="text-base font-bold text-white">{selectedNpc.name}</div>
                        <div className="text-xs text-slate-400">{selectedNpc.role} · {selectedNpc.city}</div>
                      </div>
                    </div>
                    <div className="text-right">
                      {onGoNpc && (
                        <button
                          type="button"
                          onClick={() => { onClose(); onGoNpc(selectedNpc.id); }}
                          className="mr-2 px-2.5 py-1 rounded-full text-xs font-semibold bg-sky-500/20 text-sky-200 border border-sky-400/30"
                        >
                          📍 去找他/她
                        </button>
                      )}
                      <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-500/20 text-rose-200 border border-rose-400/30">
                        ❤️ 好感度 {npcAffinity}
                      </span>
                    </div>
                  </div>

                  {lastStoryReply && (
                    <div className="mt-3 rounded-xl border border-emerald-400/40 bg-emerald-500/15 p-3 text-xs text-emerald-100">
                      <div className="font-bold text-emerald-300 mb-0.5">
                        {lastStoryReply.npcName} 回应（+¥{lastStoryReply.rewardYuan.toLocaleString()}）：
                      </div>
                      <div>{lastStoryReply.reply}</div>
                    </div>
                  )}

                  {currentChapter ? (
                    <div className="mt-4 space-y-3">
                      <div className="text-xs font-bold uppercase tracking-wider text-sky-300">
                        {currentChapter.title}
                      </div>
                      <div className="rounded-xl bg-white/5 border border-white/10 p-3.5 text-sm text-slate-100 leading-relaxed">
                        {(() => {
                          const mem = state.storyMemory[selectedNpc.id] ?? [];
                          const last = mem[mem.length - 1];
                          return last ? (
                            <div className="text-[11px] text-sky-300 mb-2">
                              💭 {selectedNpc.name}记得你上次选择过「{last}」{npcAffinity >= 50 ? "，对你格外热情" : ""}
                            </div>
                          ) : null;
                        })()}
                        {currentChapter.dialogue}
                      </div>
                      <div className="space-y-2 pt-1">
                        {currentChapter.choices.map((ch, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => {
                              playWinFanfare();
                              setLastStoryReply({
                                npcName: selectedNpc.name,
                                reply: ch.reply,
                                rewardYuan: ch.rewardYuan,
                              });
                              onAdvanceStoryNpc(
                                selectedNpc.id,
                                selectedNpc.name,
                                ch.text,
                                ch.reply,
                                ch.rewardYuan,
                                ch.affinityGain,
                              );
                            }}
                            className="w-full text-left rounded-xl border border-amber-400/30 bg-amber-500/10 hover:bg-amber-500/20 px-3.5 py-2.5 transition"
                          >
                            <div className="text-xs font-semibold text-amber-100">
                              {idx === 0 ? "A." : "B."} {ch.text}
                            </div>
                            <div className="text-[11px] text-emerald-300 mt-0.5">
                              奖励 +¥{ch.rewardYuan.toLocaleString()} · 好感 +{ch.affinityGain}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="mt-6 rounded-xl border border-amber-400/40 bg-amber-500/10 p-5 text-center space-y-2">
                      <div className="text-3xl">🏆</div>
                      <div className="text-sm font-bold text-amber-200">
                        已与「{selectedNpc.name}」圆满完成全部 3 章湾区故事！
                      </div>
                      <div className="text-xs text-slate-300">
                        你们已成为大湾区生死之交（好感度 {npcAffinity}），去探索其他剧情人物的支线吧！
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
