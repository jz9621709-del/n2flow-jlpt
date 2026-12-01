import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Award,
  CalendarClock,
  Flame,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import { useN2Store } from "../store/useN2Store";
import {
  DAILY_GRAMMAR_BROWSE_POINTS,
  DUOLINGO_POINTS,
  FULL_TASK_BONUS,
  MAX_LESSON_POINTS_DAYS,
  MOJITEST_COMBO_BONUS,
  MOJITEST_NEW_POINTS,
  MOJITEST_REVIEW_POINTS,
  PER_EXTRA_TASK_BONUS,
  REDEEM_CATALOG,
  STREAK_TIERS,
  calcRedeemQuote,
  calcStreak,
  countPriorLessonStudyDays,
  getNextTier,
  getProtectedRestSet,
  getTierForStreak,
  previewTodayCheckinPoints,
  resolveRewardTargetDate,
} from "../engine/points";
import { addDays, formatShortDate, todayStr, weekdayCn } from "../engine/dates";
import { getTodayPlan } from "../engine/scheduler";
import { AnimatedNumber, GlassModal, SwissTag } from "./SwissUI";
import { burstFromEvent } from "./SparkBurst";

export function PointsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const state = useN2Store();
  const today = todayStr();
  const protectedSet = getProtectedRestSet(state);
  const isDateOccupied = (d: string) =>
    protectedSet.has(d) || state.restDates.includes(d) || !!state.checkins[d]?.completedAt;

  const [postponeTargetDate, setPostponeTargetDate] = useState(() =>
    resolveRewardTargetDate(state, "postpone_1d", today)
  );
  const [restTargetDate, setRestTargetDate] = useState(() =>
    resolveRewardTargetDate(state, "postpone_1d", today)
  );

  useEffect(() => {
    if (!open) return;
    const firstRedeemable = resolveRewardTargetDate(state, "postpone_1d", today);
    setPostponeTargetDate(firstRedeemable);
    setRestTargetDate(firstRedeemable);
  }, [open, today]);

  useEffect(() => {
    if (!open) return;
    const firstRedeemable = resolveRewardTargetDate(state, "postpone_1d", today);
    if (
      firstRedeemable !== postponeTargetDate &&
      (postponeTargetDate < today || isDateOccupied(postponeTargetDate))
    ) {
      setPostponeTargetDate(firstRedeemable);
    }
    if (
      firstRedeemable !== restTargetDate &&
      (restTargetDate < today || isDateOccupied(restTargetDate))
    ) {
      setRestTargetDate(firstRedeemable);
    }
  }, [
    open,
    today,
    postponeTargetDate,
    restTargetDate,
    state.checkins,
    state.restDates,
    state.redeemedRestDates,
    state.weeklyRestByWeek,
    state.forceMajeureDates,
  ]);

  const streak = calcStreak(state, today);
  const todayPlan = getTodayPlan(state);
  const overLessonDayCap =
    todayPlan.type === "learn" &&
    countPriorLessonStudyDays(state, todayPlan.lessonId, today) >= MAX_LESSON_POINTS_DAYS;
  const preview = previewTodayCheckinPoints(
    state,
    {
      allTasksDone: true,
      isUnitReview: todayPlan.type === "unit-review",
      overLessonDayCap,
    },
    today
  );
  const currentTier = getTierForStreak(Math.max(1, streak.current));
  const nextTier = getNextTier(streak.current);

  const handleRedeem = (
    id: "postpone_1d" | "extra_rest_day" | "recover_yesterday",
    e: React.MouseEvent<HTMLButtonElement>
  ) => {
    const requested =
      id === "extra_rest_day"
        ? restTargetDate
        : id === "postpone_1d"
        ? postponeTargetDate
        : today;
    const res = state.redeemReward(id, requested);
    if (res.ok) burstFromEvent(e, { tone: "cobalt", count: 16, spread: 72 });
    state.toast(res.message, res.ok ? "ok" : "warn");
  };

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
      index="PTS // POINTS STORE"
      title="积分中心 · 动态兑换商店"
      subtitle="短间隔兑换触发动态溢价 · 满 14 天冷却回 1.0x"
    >
      {/* Apple Card style Dark Obsidian Hero */}
      <div className="liquid-card-ink p-5">
        <div className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-gradient-to-br from-rose-500/35 via-violet-500/25 to-transparent blur-2xl" />
        <div className="relative flex items-end justify-between gap-3">
          <div>
            <p className="swiss-index text-white/55">AVAILABLE BALANCE</p>
            <div className="mt-2 flex items-baseline gap-2">
              <AnimatedNumber
                value={state.points}
                className="font-mono text-[46px] font-extrabold leading-none tracking-[-0.05em] text-white"
              />
              <span className="font-mono text-[13px] font-bold text-rose-400">PTS</span>
            </div>
          </div>
          <div className="text-right">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1 font-mono text-[11px] font-bold">
              <Flame size={12} className="text-rose-400" />
              {streak.current} DAYS
            </div>
            <p className="mt-1.5 font-mono text-[10.5px] text-white/55">
              {streak.todayDone
                ? "今日主线已入账"
                : overLessonDayCap
                ? "本课超3天 · 仅保连击 (+0P)"
                : `今日满打 +${preview.total}P`}
            </p>
          </div>
        </div>

        <div className="relative mt-4 grid grid-cols-3 divide-x divide-white/12 border-t border-white/12 pt-3 font-mono text-[10.5px]">
          <div className="pr-2">
            <span className="text-white/50">主线</span>
            <p className="mt-0.5 font-bold text-white">
              {overLessonDayCap
                ? "0P (超3天)"
                : `+${currentTier.total} (+${PER_EXTRA_TASK_BONUS}×N/+${FULL_TASK_BONUS})`}
            </p>
          </div>
          <div className="px-2">
            <span className="text-white/50">MOJI · 多邻国</span>
            <p className="mt-0.5 font-bold text-emerald-400">
              +{mojiMax}P / +{DUOLINGO_POINTS}P
            </p>
          </div>
          <div className="pl-2">
            <span className="text-white/50">语法</span>
            <p className="mt-0.5 font-bold text-sky-300">+{DAILY_GRAMMAR_BROWSE_POINTS}P</p>
          </div>
        </div>
      </div>

      {/* Streak Multiplier Ladder */}
      <div className="mt-5">
        <div className="mb-2 flex items-center justify-between px-0.5">
          <span className="flex items-center gap-1.5 text-[12px] font-bold text-swiss-ink">
            <TrendingUp size={13} className="text-swiss-red" />
            连击递增阶梯
          </span>
          {nextTier && (
            <span className="font-mono text-[10.5px] text-swiss-ink3">
              再 {nextTier.daysNeeded} 天 → +{nextTier.tier.total}P
            </span>
          )}
        </div>
        <div className="grid grid-cols-3 gap-2">
          {STREAK_TIERS.map((tier) => {
            const isCurrent = tier.minDays === currentTier.minDays;
            const unlocked = streak.current >= tier.minDays;
            return (
              <div
                key={tier.minDays}
                className={`rounded-[18px] border px-3 py-2.5 transition ${
                  isCurrent
                    ? "border-swiss-red/30 bg-swiss-redSoft"
                    : unlocked
                    ? "border-swiss-emerald/25 bg-swiss-emeraldSoft/80"
                    : "border-white/90 bg-white/75"
                }`}
              >
                <p className="text-[10px] font-medium text-swiss-ink3">{tier.label}</p>
                <p className="mt-1 font-mono text-[14px] font-bold text-swiss-ink tnum">
                  +{tier.total}
                  <span className="ml-0.5 text-[9.5px] font-normal text-swiss-ink3">P</span>
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Concise Penalty & Surge Rules */}
      <div className="mt-4 rounded-[20px] border border-swiss-red/20 bg-swiss-redSoft/80 p-3.5 text-[11px] leading-relaxed text-swiss-ink2">
        <p className="flex items-center gap-1.5 font-bold text-swiss-red">
          <AlertTriangle size={12} />
          未打卡扣分与动态溢价
        </p>
        <p className="mt-1">
          漏打卡首日 <b className="font-mono text-swiss-red">-20P</b>（连漏{" "}
          <b className="font-mono text-swiss-red">-30P/天</b>）。顺延券、额外休息日与补签护盾均适用动态溢价（紧贴免费休{" "}
          <b>+50%</b>、紧贴兑换连休 <b>+100%</b>、14天内高频 <b>+25%/次</b>，封顶 <b>5.0x</b>，满 14 天回 <b>1.0x</b>）；顺延券会中断连续打卡，额外休息日不断卡；遇不可抗力可在私教免费调期。
        </p>
      </div>

      {/* Redeem Store */}
      <div className="mt-5">
        <div className="mb-2 flex items-center gap-1.5 px-0.5 text-[12px] font-bold text-swiss-ink">
          <ShieldCheck size={14} className="text-swiss-cobalt" />
          积分兑换商店
        </div>

        <div className="space-y-2.5">
          {REDEEM_CATALOG.map((item) => {
            const hasDatePicker = item.id === "postpone_1d" || item.id === "extra_rest_day";
            const requested =
              item.id === "extra_rest_day"
                ? restTargetDate
                : item.id === "postpone_1d"
                ? postponeTargetDate
                : today;
            const quote = calcRedeemQuote(state, item.id, requested);
            const canAfford = state.points >= quote.finalCost;
            const pct = Math.min(100, Math.round((state.points / quote.finalCost) * 100));
            const deficit = Math.max(0, quote.finalCost - state.points);
            const disabledRecover = item.id === "recover_yesterday" && !streak.yesterdayMissed;
            const disabledOccupied =
              item.id === "extra_rest_day" && isDateOccupied(quote.targetDate);
            const isSurged = quote.multiplier > 1;
            const selectedDate = item.id === "postpone_1d" ? postponeTargetDate : restTargetDate;
            const setSelectedDate =
              item.id === "postpone_1d" ? setPostponeTargetDate : setRestTargetDate;
            const effectiveLabel =
              quote.targetDate === today
                ? "今天"
                : `${formatShortDate(quote.targetDate)} ${weekdayCn(quote.targetDate).slice(1)}`;

            return (
              <div
                key={item.id}
                className={`rounded-[22px] border p-4 shadow-sm transition ${
                  quote.surgeLevel === "extreme"
                    ? "border-swiss-red/35 bg-swiss-redSoft/55"
                    : quote.surgeLevel === "hot"
                    ? "border-swiss-amber/30 bg-white/90"
                    : "border-white/90 bg-white/80"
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
                      <h4 className="text-[13.5px] font-bold text-swiss-ink">{item.title}</h4>
                      {isSurged ? (
                        <SwissTag tone={quote.surgeLevel === "extreme" ? "red" : "amber"}>
                          {quote.multiplier}x
                        </SwissTag>
                      ) : (
                        <SwissTag tone="emerald">1.0x</SwissTag>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-swiss-ink3">
                      {item.subtitle}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono text-[10px] text-swiss-ink3/85">
                      <span>{item.effortHint}</span>
                      {hasDatePicker && (
                        <span className="font-semibold text-swiss-ink2">
                          生效日：{effectiveLabel}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!canAfford || disabledRecover || disabledOccupied}
                    onClick={(e) => handleRedeem(item.id, e)}
                    className={`shrink-0 rounded-[14px] px-3.5 py-2 text-right font-mono transition ${
                      canAfford && !disabledRecover && !disabledOccupied
                        ? "swiss-btn-ink"
                        : "cursor-not-allowed bg-swiss-subtle text-swiss-ink3"
                    }`}
                  >
                    {isSurged && (
                      <span className="block text-[9.5px] line-through opacity-55">
                        {quote.baseCost}
                      </span>
                    )}
                    <span className="text-[12px] font-bold">{quote.finalCost} P</span>
                  </button>
                </div>

                {isSurged && (
                  <div className="mt-2.5 rounded-[14px] bg-swiss-redSoft px-3 py-1.5 text-[10.5px] text-swiss-ink2">
                    <span className="font-bold text-swiss-red">溢价：</span>
                    {quote.reasons.join(" · ")}
                    {quote.cooldownDate && (
                      <span className="ml-1 text-swiss-ink3">
                        （{formatShortDate(quote.cooldownDate)} 冷却）
                      </span>
                    )}
                  </div>
                )}

                {!canAfford && (
                  <div className="mt-2.5">
                    <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-swiss-ink3">
                      <span>积攒 {pct}%</span>
                      <span>差 {deficit} P</span>
                    </div>
                    <div className="h-[5px] overflow-hidden rounded-full bg-swiss-ink/[0.07]">
                      <div
                        className="liquid-progress-fill h-full rounded-full transition-all duration-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                )}

                {hasDatePicker && (
                  <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-swiss-line pt-2.5">
                    <CalendarClock size={12} className="shrink-0 text-swiss-ink3" />
                    {quickDates.map(({ date: d, offset }) => {
                      const checkedDone = !!state.checkins[d]?.completedAt;
                      const occupied = isDateOccupied(d);
                      const dQuote = occupied ? null : calcRedeemQuote(state, item.id, d);
                      const isSelected = !occupied && selectedDate === d;
                      return (
                        <button
                          key={d}
                          type="button"
                          disabled={occupied}
                          onClick={() => setSelectedDate(d)}
                          className={`swiss-press shrink-0 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold transition-all ${
                            occupied
                              ? "cursor-not-allowed bg-swiss-ink/[0.05] text-swiss-ink3/55 line-through"
                              : isSelected
                              ? item.id === "postpone_1d"
                                ? "bg-swiss-amber text-white shadow-sm"
                                : "bg-swiss-cobalt text-white shadow-sm"
                              : "bg-swiss-subtle text-swiss-ink2 hover:bg-white"
                          }`}
                        >
                          {d === today
                            ? "今天"
                            : offset >= 10
                            ? `${formatShortDate(d)}(+${offset}d)`
                            : `${formatShortDate(d)} ${weekdayCn(d).slice(1)}`}
                          {occupied ? (
                            <span className="ml-1 text-[9px]">{checkedDone ? "已打" : "已休"}</span>
                          ) : (
                            dQuote &&
                            dQuote.multiplier > 1 && (
                              <span
                                className={`ml-1 text-[9px] ${
                                  isSelected ? "text-amber-100" : "text-swiss-red"
                                }`}
                              >
                                {dQuote.multiplier}x
                              </span>
                            )
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {disabledRecover && (
                  <p className="mt-2 font-mono text-[10px] text-swiss-emerald">
                    ✓ 连击链完整，无需补签
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Points Ledger */}
      <div className="mt-5">
        <div className="mb-2 flex items-center justify-between px-0.5">
          <span className="flex items-center gap-1.5 text-[12px] font-bold text-swiss-ink">
            <Award size={13} className="text-swiss-ink2" />
            流水明细
          </span>
          <span className="font-mono text-[10px] text-swiss-ink3">
            RECENT {Math.min(20, state.pointsLedger.length)}
          </span>
        </div>
        <div className="max-h-[190px] divide-y divide-swiss-line overflow-y-auto rounded-[22px] border border-white/90 bg-white/80">
          {state.pointsLedger.length === 0 ? (
            <p className="p-4 text-center font-mono text-[11px] text-swiss-ink3">暂无流水</p>
          ) : (
            state.pointsLedger.slice(0, 20).map((entry) => (
              <div key={entry.id} className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-[12px] font-medium text-swiss-ink">{entry.reason}</p>
                  <p className="font-mono text-[10px] text-swiss-ink3">
                    {entry.date} · 结余 {entry.balanceAfter} P
                  </p>
                </div>
                <span
                  className={`shrink-0 font-mono text-[12.5px] font-bold tnum ${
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
    </GlassModal>
  );
}
