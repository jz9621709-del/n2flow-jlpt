import { useState } from "react";
import {
  AlertTriangle,
  Award,
  CalendarClock,
  Flame,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { useN2Store } from "../store/useN2Store";
import {
  DAILY_GRAMMAR_BROWSE_POINTS,
  MOJITEST_COMBO_BONUS,
  MOJITEST_NEW_POINTS,
  MOJITEST_REVIEW_POINTS,
  REDEEM_CATALOG,
  STREAK_TIERS,
  calcRedeemQuote,
  calcStreak,
  getNextTier,
  getTierForStreak,
  previewTodayCheckinPoints,
} from "../engine/points";
import { addDays, formatShortDate, todayStr, weekdayCn } from "../engine/dates";
import { getTodayPlan } from "../engine/scheduler";
import { GlassModal, SwissTag } from "./SwissUI";

export function PointsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const state = useN2Store();
  const [restTargetDate, setRestTargetDate] = useState(todayStr());

  const today = todayStr();
  const streak = calcStreak(state, today);
  const todayPlan = getTodayPlan(state);
  const preview = previewTodayCheckinPoints(
    state,
    { allTasksDone: true, isUnitReview: todayPlan.type === "unit-review" },
    today
  );
  const currentTier = getTierForStreak(Math.max(1, streak.current));
  const nextTier = getNextTier(streak.current);

  const handleRedeem = (id: "postpone_1d" | "extra_rest_day" | "recover_yesterday") => {
    const res = state.redeemReward(id, id === "extra_rest_day" ? restTargetDate : today);
    state.toast(res.message, res.ok ? "ok" : "warn");
  };

  // Offer next 7 days + Day +10 + Day +14 so user can immediately see surge cooling down!
  const quickDateOffsets = [0, 1, 2, 3, 4, 5, 6, 10, 14];
  const quickDates = quickDateOffsets.map((offset) => ({
    offset,
    date: addDays(today, offset),
  }));
  const mojiMax = MOJITEST_REVIEW_POINTS + MOJITEST_NEW_POINTS + MOJITEST_COMBO_BONUS;

  return (
    <GlassModal
      open={open}
      onClose={onClose}
      index="PTS // 积分与动态防连休溢价"
      title="积分中心 · 高阶兑换商店"
      subtitle="主线连击 + MOJiTest 每日复习新学 + 单课语法浏览累积积分 · 连续或短间隔兑换自动触发溢价激增"
    >
      {/* Balance Hero Card */}
      <div className="glass-panel-dark relative overflow-hidden rounded-2xl p-4 text-white">
        <div className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-swiss-red/30 blur-2xl" />
        <div className="relative flex items-end justify-between">
          <div>
            <p className="swiss-index text-white/60">AVAILABLE BALANCE</p>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-[42px] font-bold leading-none tracking-[-0.04em] tnum">
                {state.points}
              </span>
              <span className="font-mono text-[13px] font-semibold text-swiss-red">PTS</span>
            </div>
          </div>
          <div className="text-right">
            <div className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold">
              <Flame size={13} className="text-swiss-red" />
              连击 {streak.current} 天
            </div>
            <p className="mt-1.5 text-[10.5px] text-white/65">
              {streak.todayDone
                ? "今日主线积分已入账"
                : `今日全满主线可得 +${preview.total} PTS`}
            </p>
          </div>
        </div>

        <div className="relative mt-3.5 grid grid-cols-3 gap-2 border-t border-white/10 pt-3 text-[10.5px]">
          <div>
            <span className="text-white/55">主线打卡</span>
            <p className="mt-0.5 font-mono font-semibold text-white">
              +{currentTier.total} (+5全满)
            </p>
          </div>
          <div>
            <span className="text-white/55">MOJiTest 词库</span>
            <p className="mt-0.5 font-mono font-semibold text-emerald-400">
              最高 +{mojiMax} PTS
            </p>
          </div>
          <div>
            <span className="text-white/55">每日一课语法</span>
            <p className="mt-0.5 font-mono font-semibold text-sky-400">
              +{DAILY_GRAMMAR_BROWSE_POINTS} PTS
            </p>
          </div>
        </div>
      </div>

      {/* Streak Multiplier Ladder */}
      <div className="mt-4">
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[12px] font-bold text-swiss-ink">
            <TrendingUp size={14} className="text-swiss-red" />
            主线连续打卡递增阶梯
          </div>
          {nextTier && (
            <span className="text-[10.5px] font-medium text-swiss-ink3">
              再坚持 <b className="text-swiss-red">{nextTier.daysNeeded}</b> 天升至 +{nextTier.tier.total} PTS/天
            </span>
          )}
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {STREAK_TIERS.map((tier) => {
            const isCurrent = tier.minDays === currentTier.minDays;
            const unlocked = streak.current >= tier.minDays;
            return (
              <div
                key={tier.minDays}
                className={`rounded-xl border px-2.5 py-2 transition ${
                  isCurrent
                    ? "border-swiss-red bg-swiss-redSoft"
                    : unlocked
                    ? "border-swiss-emerald/25 bg-swiss-emeraldSoft"
                    : "border-swiss-line bg-white/60"
                }`}
              >
                <p className="text-[10px] font-medium text-swiss-ink3">{tier.label}</p>
                <p className="mt-0.5 font-mono text-[13px] font-bold text-swiss-ink tnum">
                  +{tier.total} <span className="text-[9.5px] font-normal text-swiss-ink3">PTS</span>
                </p>
                <p className="text-[9.5px] text-swiss-ink3">
                  基础10 + 连击{tier.bonus}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Surge Pricing & Auto-Penalty Rules */}
      <div className="mt-5 space-y-2">
        <div className="rounded-2xl border border-swiss-red/25 bg-swiss-redSoft p-3">
          <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-swiss-red">
            <AlertTriangle size={13} />
            未上线打卡自动扣分 & AI 私教同步扣费
          </div>
          <p className="mt-1 text-[10.5px] leading-relaxed text-swiss-ink2">
            当日未打卡且未设休息/护盾，次日上线自动扣 <b>-20 PTS</b>（连续漏卡 <b>-30 PTS/天</b>，最低扣至 0）；向 AI 私教申请普通顺延/休息会自动扣除下方商店实时积分；遇<b>急事或不可抗力</b>说明原因，AI 可免扣分直接整段调整日期。
          </p>
        </div>

        <div className="rounded-2xl border border-swiss-amber/25 bg-swiss-amberSoft p-3">
          <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-swiss-amber">
            <AlertTriangle size={13} />
            防连休动态溢价机制（间隔越近，花费暴涨）
          </div>
          <p className="mt-1 text-[10.5px] leading-relaxed text-swiss-ink2">
            间隔 ≥14 天恢复原价 <b>1.0x</b>；间隔 7–13 天 <b>+15%</b>、4–6 天 <b>+35%</b>、2–3 天 <b>+60%</b>、紧贴免费休息日 <b>+50%</b>、紧贴上次兑换连休 <b>+100%</b>；14 天内每次高频再叠加 <b>+25%</b>，连续 3 天+ 额外指数暴涨（封顶 5.0x）。
          </p>
        </div>
      </div>

      {/* Redeem Store */}
      <div className="mt-3.5">
        <div className="mb-2 flex items-center gap-1.5 text-[12px] font-bold text-swiss-ink">
          <ShieldCheck size={14} className="text-swiss-cobalt" />
          积分兑换（全部受护盾保护，不打断打卡）
        </div>

        <div className="space-y-2.5">
          {REDEEM_CATALOG.map((item) => {
            const requested = item.id === "extra_rest_day" ? restTargetDate : today;
            const quote = calcRedeemQuote(state, item.id, requested);
            const canAfford = state.points >= quote.finalCost;
            const pct = Math.min(100, Math.round((state.points / quote.finalCost) * 100));
            const deficit = Math.max(0, quote.finalCost - state.points);
            const disabledRecover = item.id === "recover_yesterday" && !streak.yesterdayMissed;
            const isSurged = quote.multiplier > 1;

            return (
              <div
                key={item.id}
                className={`rounded-2xl border p-3 shadow-sm transition ${
                  quote.surgeLevel === "extreme"
                    ? "border-swiss-red/40 bg-swiss-redSoft/40"
                    : quote.surgeLevel === "hot"
                    ? "border-swiss-amber/35 bg-white/85"
                    : "border-swiss-line bg-white/75"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <SwissTag
                        tone={
                          item.id === "extra_rest_day"
                            ? "cobalt"
                            : item.id === "postpone_1d"
                            ? "amber"
                            : "red"
                        }
                      >
                        {item.badge}
                      </SwissTag>
                      <h4 className="text-[13px] font-bold text-swiss-ink">{item.title}</h4>
                      {isSurged ? (
                        <SwissTag tone={quote.surgeLevel === "extreme" ? "red" : "amber"}>
                          溢价 {quote.multiplier}x
                        </SwissTag>
                      ) : (
                        <SwissTag tone="emerald">原价 1.0x</SwissTag>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-swiss-ink3">
                      {item.subtitle}
                    </p>
                  </div>
                  <button
                    disabled={!canAfford || disabledRecover}
                    onClick={() => handleRedeem(item.id)}
                    className={`shrink-0 rounded-xl px-3 py-2 text-right font-mono transition ${
                      canAfford && !disabledRecover
                        ? "swiss-btn-ink hover:opacity-90"
                        : "cursor-not-allowed border border-swiss-line bg-swiss-bg text-swiss-ink3"
                    }`}
                  >
                    {isSurged && (
                      <span className="block text-[9.5px] line-through opacity-60">
                        {quote.baseCost}
                      </span>
                    )}
                    <span className="text-[12px] font-bold">{quote.finalCost} PTS</span>
                  </button>
                </div>

                {/* Live Surge Breakdown */}
                {isSurged && (
                  <div className="mt-2 rounded-xl border border-swiss-red/20 bg-white/80 px-2.5 py-1.5 text-[10.5px] text-swiss-ink2">
                    <span className="font-semibold text-swiss-red">激增原因：</span>
                    {quote.reasons.join(" · ")}
                    {quote.cooldownDate && (
                      <span className="ml-1 text-swiss-ink3">
                        （{formatShortDate(quote.cooldownDate)} 后冷却回原价）
                      </span>
                    )}
                  </div>
                )}

                {/* Progress bar when accumulating toward dynamic threshold */}
                {!canAfford && (
                  <div className="mt-2">
                    <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-swiss-ink3">
                      <span>积攒进度 {pct}%</span>
                      <span>还差 {deficit} PTS</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-swiss-ink/[0.08]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-swiss-ink to-swiss-red transition-all duration-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                )}

                {item.id === "extra_rest_day" && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-swiss-line pt-2">
                    <CalendarClock size={12} className="shrink-0 text-swiss-ink3" />
                    <span className="shrink-0 text-[10px] text-swiss-ink3">指定日期:</span>
                    {quickDates.map(({ date: d, offset }) => {
                      const dQuote = calcRedeemQuote(state, "extra_rest_day", d);
                      return (
                        <button
                          key={d}
                          onClick={() => setRestTargetDate(d)}
                          className={`shrink-0 rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold transition ${
                            restTargetDate === d
                              ? "bg-swiss-cobalt text-white"
                              : "bg-swiss-bg text-swiss-ink2 hover:bg-white"
                          }`}
                        >
                          {d === today
                            ? "今天"
                            : offset >= 10
                            ? `${formatShortDate(d)} (+${offset}天)`
                            : `${formatShortDate(d)} ${weekdayCn(d).slice(1)}`}
                          {dQuote.multiplier > 1 && (
                            <span
                              className={`ml-1 text-[9px] ${
                                restTargetDate === d ? "text-amber-200" : "text-swiss-red"
                              }`}
                            >
                              {dQuote.multiplier}x
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {disabledRecover && (
                  <p className="mt-1.5 text-[10px] text-swiss-emerald">
                    ✓ 当前连续打卡链完整，暂无需使用补签护盾
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Points Ledger */}
      <div className="mt-5">
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[12px] font-bold text-swiss-ink">
            <Award size={14} className="text-swiss-ink2" />
            积分流水明细
          </div>
          <span className="font-mono text-[10px] text-swiss-ink3">
            最近 {Math.min(20, state.pointsLedger.length)} 条
          </span>
        </div>
        <div className="max-h-[190px] divide-y divide-swiss-line overflow-y-auto rounded-2xl border border-swiss-line bg-white/70">
          {state.pointsLedger.length === 0 ? (
            <p className="p-4 text-center text-[11.5px] text-swiss-ink3">暂无积分流水</p>
          ) : (
            state.pointsLedger.slice(0, 20).map((entry) => (
              <div key={entry.id} className="flex items-center justify-between gap-2 px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-[11.5px] font-medium text-swiss-ink">
                    {entry.reason}
                  </p>
                  <p className="font-mono text-[10px] text-swiss-ink3">
                    {entry.date} · 结余 {entry.balanceAfter} PTS
                  </p>
                </div>
                <span
                  className={`shrink-0 font-mono text-[12px] font-bold tnum ${
                    entry.delta >= 0 ? "text-swiss-emerald" : "text-swiss-red"
                  }`}
                >
                  {entry.delta >= 0 ? `+${entry.delta}` : entry.delta}
                </span>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="mt-3 flex items-center gap-1.5 text-[10.5px] text-swiss-ink3">
        <Sparkles size={12} className="text-swiss-red" />
        积分来源：主线打卡（+10~40）+ 五维全满（+5）+ MOJiTest 复习/新学（最高 +15）+ 每日语法浏览（+4）
      </div>
    </GlassModal>
  );
}
