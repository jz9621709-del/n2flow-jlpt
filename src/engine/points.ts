import type { PersistedN2State } from "../types";
import { addDays, diffDays, getWeekKey, todayStr } from "./dates";

export interface StreakTier {
  minDays: number;
  label: string;
  base: number;
  bonus: number;
  total: number;
}

export const BASE_CHECKIN_POINTS = 10;
export const PER_EXTRA_TASK_BONUS = 2;
export const FULL_TASK_BONUS = 3;
export const MAX_LESSON_POINTS_DAYS = 3;
export const UNIT_REVIEW_BONUS = 15;

/** MOJiTest daily cross-study vocab checkoff rewards */
export const MOJITEST_REVIEW_POINTS = 6;
export const MOJITEST_NEW_POINTS = 6;
export const MOJITEST_COMBO_BONUS = 3; // Total +15 PTS when both done

/** Duolingo daily checkoff reward */
export const DUOLINGO_POINTS = 2;

/** Daily single-lesson Ebbinghaus grammar focus browse reward */
export const DAILY_GRAMMAR_BROWSE_POINTS = 4;

/** Automatic penalty when a past day ends with no check-in and no rest protection */
export const MISSED_DAY_PENALTY_BASE = 20;
export const MISSED_DAY_PENALTY_CONSECUTIVE = 30;

export const STREAK_TIERS: StreakTier[] = [
  { minDays: 1, label: "起步 · 1 天", base: 10, bonus: 0, total: 10 },
  { minDays: 2, label: "热身 · 2–3 天", base: 10, bonus: 4, total: 14 },
  { minDays: 4, label: "惯性 · 4–6 天", base: 10, bonus: 8, total: 18 },
  { minDays: 7, label: "周冠 · 7–13 天", base: 10, bonus: 14, total: 24 },
  { minDays: 14, label: "深潜 · 14–29 天", base: 10, bonus: 20, total: 30 },
  { minDays: 30, label: "大师 · 30+ 天", base: 10, bonus: 30, total: 40 },
];

export type RewardId = "postpone_1d" | "extra_rest_day" | "recover_yesterday";

export interface RedeemOption {
  id: RewardId;
  title: string;
  subtitle: string;
  cost: number;
  badge: string;
  effortHint: string;
}

/** Base thresholds (1.0x when cooled down >= 14 days) */
export const REDEEM_CATALOG: RedeemOption[] = [
  {
    id: "postpone_1d",
    title: "顺延 1 天券",
    subtitle: "将今日主线向后顺延 1 天，免自动扣分，但会中断连续打卡",
    cost: 150,
    badge: "顺延",
    effortHint: "基础 150 PTS（间隔越近越贵 · 会断卡）",
  },
  {
    id: "extra_rest_day",
    title: "额外自主休息日",
    subtitle: "本周免费休息日已用时，任选今天或未来一天免打卡休息不断卡",
    cost: 210,
    badge: "休息",
    effortHint: "基础 210 PTS（紧贴连休翻倍起）",
  },
  {
    id: "recover_yesterday",
    title: "昨日补签护盾",
    subtitle: "昨天漏打卡时立即修补记忆链条，恢复连击并退还昨日未打卡扣分",
    cost: 250,
    badge: "补签",
    effortHint: "基础 250 PTS（高阶连击挽救）",
  },
];

export interface RedeemPriceQuote {
  rewardId: RewardId;
  targetDate: string;
  baseCost: number;
  finalCost: number;
  multiplier: number;
  surgeLevel: "normal" | "warm" | "hot" | "extreme";
  reasons: string[];
  minGapDays: number | null;
  recentCount14d: number;
  consecutiveChain: number;
  cooldownDate: string | null;
}

export function getTierForStreak(streakAfterCheckin: number): StreakTier {
  const days = Math.max(1, streakAfterCheckin);
  let matched = STREAK_TIERS[0];
  for (const t of STREAK_TIERS) {
    if (days >= t.minDays) matched = t;
  }
  return matched;
}

export function getNextTier(streakDays: number): { tier: StreakTier; daysNeeded: number } | null {
  for (const t of STREAK_TIERS) {
    if (t.minDays > streakDays) {
      return { tier: t, daysNeeded: t.minDays - streakDays };
    }
  }
  return null;
}

/** All dates that are protected rest days (never break streak and never trigger missed-day penalty!) */
export function getProtectedRestSet(
  state: Pick<PersistedN2State, "weeklyRestByWeek" | "redeemedRestDates" | "forceMajeureDates">
): Set<string> {
  const s = new Set<string>();
  for (const d of Object.values(state.weeklyRestByWeek ?? {})) {
    if (d) s.add(d);
  }
  for (const d of state.redeemedRestDates ?? []) {
    if (d) s.add(d);
  }
  for (const d of state.forceMajeureDates ?? []) {
    if (d) s.add(d);
  }
  return s;
}

export function getWeeklyRestDate(
  state: Pick<PersistedN2State, "weeklyRestByWeek">,
  dateStr = todayStr()
): string | null {
  const wk = getWeekKey(dateStr);
  return state.weeklyRestByWeek?.[wk] ?? null;
}

export function isWeeklyRestDate(
  state: Pick<PersistedN2State, "weeklyRestByWeek">,
  dateStr: string
): boolean {
  const wk = getWeekKey(dateStr);
  return state.weeklyRestByWeek?.[wk] === dateStr;
}

export function isRedeemedRestDate(
  state: Pick<PersistedN2State, "redeemedRestDates">,
  dateStr: string
): boolean {
  return (state.redeemedRestDates ?? []).includes(dateStr);
}

export function isForceMajeureDate(
  state: Pick<PersistedN2State, "forceMajeureDates">,
  dateStr: string
): boolean {
  return (state.forceMajeureDates ?? []).includes(dateStr);
}

/** Resolves the actual effective date for a given reward before quoting/redeeming */
export function resolveRewardTargetDate(
  state: Pick<
    PersistedN2State,
    "weeklyRestByWeek" | "redeemedRestDates" | "forceMajeureDates" | "restDates" | "checkins"
  >,
  rewardId: RewardId,
  requestedDate = todayStr()
): string {
  const today = todayStr();
  if (rewardId === "recover_yesterday") {
    return addDays(today, -1);
  }
  if (rewardId === "postpone_1d") {
    const protectedSet = getProtectedRestSet(state);
    let chosen = requestedDate;
    let guard = 0;
    while (
      (protectedSet.has(chosen) ||
        state.restDates.includes(chosen) ||
        !!state.checkins[chosen]?.completedAt) &&
      guard < 45
    ) {
      chosen = addDays(chosen, 1);
      guard += 1;
    }
    return chosen;
  }
  return requestedDate;
}

/**
 * Dynamic Surge Pricing for consecutive or closely spaced rest/postpone redemptions:
 * - Closer interval to previous redeemed/rest days => sharper price multiplier.
 * - Consecutive multi-day chains escalate exponentially to discourage slacking loops.
 * - Cools back to 1.0x after 14 clean days with no redeemed rest/postpone.
 */
export function calcRedeemQuote(
  state: Pick<
    PersistedN2State,
    "weeklyRestByWeek" | "redeemedRestDates" | "forceMajeureDates" | "restDates" | "checkins"
  > &
    Partial<Pick<PersistedN2State, "postpones">>,
  rewardId: RewardId,
  requestedDate = todayStr()
): RedeemPriceQuote {
  const item = REDEEM_CATALOG.find((r) => r.id === rewardId) ?? REDEEM_CATALOG[0];
  const baseCost = item.cost;
  const targetDate = resolveRewardTargetDate(state, rewardId, requestedDate);

  const redeemed = Array.from(
    new Set([
      ...(state.redeemedRestDates ?? []),
      ...(state.restDates ?? []),
      ...(state.postpones ?? []),
    ])
  ).filter((d) => d !== targetDate);
  const weeklyDates = Object.values(state.weeklyRestByWeek ?? {}).filter(
    (d): d is string => !!d && d !== targetDate
  );
  const allRestSet = new Set<string>([...redeemed, ...weeklyDates]);

  let minGapRedeemed: number | null = null;
  let latestRedeemed: string | null = null;
  for (const d of redeemed) {
    const gap = Math.abs(diffDays(d, targetDate));
    if (minGapRedeemed === null || gap < minGapRedeemed) minGapRedeemed = gap;
    if (!latestRedeemed || d > latestRedeemed) latestRedeemed = d;
  }

  let minGapAnyRest: number | null = null;
  for (const d of allRestSet) {
    const gap = Math.abs(diffDays(d, targetDate));
    if (minGapAnyRest === null || gap < minGapAnyRest) minGapAnyRest = gap;
  }

  let consecutiveBefore = 0;
  for (let step = 1; step <= 14; step++) {
    if (allRestSet.has(addDays(targetDate, -step))) consecutiveBefore += 1;
    else break;
  }
  let consecutiveAfter = 0;
  for (let step = 1; step <= 14; step++) {
    if (allRestSet.has(addDays(targetDate, step))) consecutiveAfter += 1;
    else break;
  }
  const consecutiveChain = consecutiveBefore + consecutiveAfter;

  const recentCount14d = redeemed.filter((d) => Math.abs(diffDays(d, targetDate)) <= 14).length;

  let extraFactor = 0;
  const reasons: string[] = [];

  if (minGapRedeemed === 1) {
    extraFactor += 1.0;
    reasons.push("紧贴上次兑换连休 +100%");
  } else if (minGapRedeemed !== null && minGapRedeemed <= 3) {
    extraFactor += 0.6;
    reasons.push(`距上次兑换仅 ${minGapRedeemed} 天 +60%`);
  } else if (minGapAnyRest === 1) {
    extraFactor += 0.5;
    reasons.push("紧贴免费休息日连休 +50%");
  } else if (minGapRedeemed !== null && minGapRedeemed <= 6) {
    extraFactor += 0.35;
    reasons.push(`距上次兑换仅 ${minGapRedeemed} 天 +35%`);
  } else if (minGapRedeemed !== null && minGapRedeemed <= 13) {
    extraFactor += 0.15;
    reasons.push(`14天冷却期内（间隔 ${minGapRedeemed} 天）+15%`);
  }

  if (consecutiveChain >= 2) {
    const chainAdd = Number(((consecutiveChain - 1) * 0.75).toFixed(2));
    extraFactor += chainAdd;
    reasons.push(`连续 ${consecutiveChain + 1} 天休息暴涨 +${Math.round(chainAdd * 100)}%`);
  }

  if (recentCount14d >= 1) {
    const freqAdd = Number((recentCount14d * 0.25).toFixed(2));
    extraFactor += freqAdd;
    reasons.push(`14天内第 ${recentCount14d + 1} 次兑换 +${Math.round(freqAdd * 100)}%`);
  }

  const multiplier = Math.min(5, Number((1 + extraFactor).toFixed(2)));
  const finalCost = Math.round((baseCost * multiplier) / 5) * 5;

  const surgeLevel: RedeemPriceQuote["surgeLevel"] =
    multiplier >= 2.2
      ? "extreme"
      : multiplier >= 1.5
      ? "hot"
      : multiplier > 1
      ? "warm"
      : "normal";

  const cooldownDate =
    latestRedeemed && multiplier > 1 ? addDays(latestRedeemed, 14) : null;

  return {
    rewardId,
    targetDate,
    baseCost,
    finalCost,
    multiplier,
    surgeLevel,
    reasons,
    minGapDays: minGapRedeemed ?? minGapAnyRest,
    recentCount14d,
    consecutiveChain,
    cooldownDate,
  };
}

/** Simulates multi-day sequential redemptions with exact cumulative surge pricing */
export function calcMultiDayRedeemQuotes(
  state: Pick<
    PersistedN2State,
    "weeklyRestByWeek" | "redeemedRestDates" | "forceMajeureDates" | "restDates" | "checkins"
  > &
    Partial<Pick<PersistedN2State, "postpones">>,
  rewardId: RewardId,
  days = 1,
  startDate = todayStr()
): { quotes: RedeemPriceQuote[]; totalCost: number } {
  const count = rewardId === "recover_yesterday" ? 1 : Math.max(1, Math.min(7, days));
  const simRedeemed = [...(state.redeemedRestDates ?? [])];
  const simRestDates = [...(state.restDates ?? [])];
  const simPostpones = [...(state.postpones ?? [])];
  const quotes: RedeemPriceQuote[] = [];
  let cursor = startDate;

  for (let i = 0; i < count; i++) {
    const simState = {
      ...state,
      redeemedRestDates: simRedeemed,
      restDates: simRestDates,
      postpones: simPostpones,
    };
    const q = calcRedeemQuote(simState, rewardId, cursor);
    quotes.push(q);
    if (rewardId === "postpone_1d") {
      if (!simRestDates.includes(q.targetDate)) simRestDates.push(q.targetDate);
      if (!simPostpones.includes(q.targetDate)) simPostpones.push(q.targetDate);
    } else if (!simRedeemed.includes(q.targetDate)) {
      simRedeemed.push(q.targetDate);
    }
    cursor = addDays(q.targetDate, 1);
  }

  return {
    quotes,
    totalCost: quotes.reduce((sum, q) => sum + q.finalCost, 0),
  };
}

/**
 * Computes active & longest check-in streak.
 * Weekly rest days, points-redeemed extra rest shield days, and AI force-majeure dates
 * smoothly bridge across gaps and NEVER break the streak.
 * Plain postpone days (`restDates`) exempt missed-day penalty but DO break the streak.
 */
export function calcStreak(
  state: Pick<
    PersistedN2State,
    "checkins" | "weeklyRestByWeek" | "redeemedRestDates" | "forceMajeureDates" | "restDates"
  >,
  today = todayStr()
): {
  current: number;
  longest: number;
  todayDone: boolean;
  todayProtectedRest: boolean;
  todayPostponed: boolean;
  bridgedRestCount: number;
  yesterdayMissed: boolean;
} {
  const checkedSet = new Set(
    Object.entries(state.checkins)
      .filter(([, r]) => !!r.completedAt)
      .map(([d]) => d)
  );
  const protectedSet = getProtectedRestSet(state);
  const postponedSet = new Set(state.restDates ?? []);

  const todayDone = checkedSet.has(today);
  const todayProtectedRest = !todayDone && protectedSet.has(today);
  const todayPostponed = !todayDone && !todayProtectedRest && postponedSet.has(today);

  let current = 0;
  let bridgedRestCount = 0;
  let cursor =
    todayDone || todayProtectedRest || todayPostponed ? today : addDays(today, -1);

  for (let guard = 0; guard < 1500; guard++) {
    if (checkedSet.has(cursor)) {
      current += 1;
      cursor = addDays(cursor, -1);
    } else if (protectedSet.has(cursor)) {
      bridgedRestCount += 1;
      cursor = addDays(cursor, -1);
    } else {
      break;
    }
  }

  const sortedChecked = [...checkedSet].sort();
  let longest = current;
  let run = 0;
  let prev = "";
  for (const d of sortedChecked) {
    if (!prev) {
      run = 1;
    } else {
      const gap = diffDays(prev, d);
      if (gap === 1) {
        run += 1;
      } else if (gap > 1 && gap <= 60) {
        let allBridged = true;
        for (let step = 1; step < gap; step++) {
          if (!protectedSet.has(addDays(prev, step))) {
            allBridged = false;
            break;
          }
        }
        run = allBridged ? run + 1 : 1;
      } else {
        run = 1;
      }
    }
    if (run > longest) longest = run;
    prev = d;
  }

  const yesterday = addDays(today, -1);
  const dayBefore = addDays(today, -2);
  const yesterdayMissed =
    !checkedSet.has(yesterday) &&
    !protectedSet.has(yesterday) &&
    (checkedSet.has(dayBefore) || protectedSet.has(dayBefore));

  return {
    current,
    longest: Math.max(longest, current),
    todayDone,
    todayProtectedRest,
    todayPostponed,
    bridgedRestCount,
    yesterdayMissed,
  };
}

/** Counts distinct past study days (< today) already checked/progressed on this lesson */
export function countPriorLessonStudyDays(
  state: Pick<PersistedN2State, "checkins" | "lessons">,
  lessonId: number,
  today = todayStr()
): number {
  const studyDates = new Set<string>();
  for (const [d, rec] of Object.entries(state.checkins ?? {})) {
    if (d < today && rec?.completedAt && !rec.isReviewDay && rec.lessonId === lessonId) {
      studyDates.add(d);
    }
  }
  const completedTasks = state.lessons?.[lessonId]?.completedTasks ?? {};
  for (const doneDate of Object.values(completedTasks)) {
    if (doneDate && doneDate < today) {
      studyDates.add(doneDate);
    }
  }
  return studyDates.size;
}

export function calcCheckinTaskBonus(
  todayCheckedCount: number,
  allTasksDone: boolean,
  overLessonDayCap = false
): {
  extraTaskBonus: number;
  fullTaskBonus: number;
} {
  if (overLessonDayCap) {
    return { extraTaskBonus: 0, fullTaskBonus: 0 };
  }
  const extraTaskBonus =
    todayCheckedCount > 1 ? (todayCheckedCount - 1) * PER_EXTRA_TASK_BONUS : 0;
  const fullTaskBonus = todayCheckedCount >= 1 && allTasksDone ? FULL_TASK_BONUS : 0;
  return { extraTaskBonus, fullTaskBonus };
}

export function previewTodayCheckinPoints(
  state: Pick<
    PersistedN2State,
    "checkins" | "weeklyRestByWeek" | "redeemedRestDates" | "forceMajeureDates" | "restDates"
  >,
  options: {
    todayCheckedCount?: number;
    allTasksDone: boolean;
    isUnitReview: boolean;
    overLessonDayCap?: boolean;
  },
  today = todayStr()
): {
  nextStreak: number;
  tier: StreakTier;
  base: number;
  streakBonus: number;
  extraTaskBonus: number;
  fullTaskBonus: number;
  unitBonus: number;
  total: number;
  overLessonDayCap: boolean;
} {
  const streak = calcStreak(state, today);
  const nextStreak = streak.todayDone ? streak.current : streak.current + 1;
  const tier = getTierForStreak(nextStreak);

  if (options.overLessonDayCap && !options.isUnitReview) {
    return {
      nextStreak,
      tier,
      base: 0,
      streakBonus: 0,
      extraTaskBonus: 0,
      fullTaskBonus: 0,
      unitBonus: 0,
      total: 0,
      overLessonDayCap: true,
    };
  }

  const effectiveCount = options.todayCheckedCount ?? (options.allTasksDone ? 5 : 1);
  const { extraTaskBonus, fullTaskBonus } = calcCheckinTaskBonus(
    effectiveCount,
    options.allTasksDone,
    false
  );
  const unitBonus = options.isUnitReview ? UNIT_REVIEW_BONUS : 0;
  return {
    nextStreak,
    tier,
    base: tier.base,
    streakBonus: tier.bonus,
    extraTaskBonus,
    fullTaskBonus,
    unitBonus,
    total: tier.total + extraTaskBonus + fullTaskBonus + unitBonus,
    overLessonDayCap: false,
  };
}
